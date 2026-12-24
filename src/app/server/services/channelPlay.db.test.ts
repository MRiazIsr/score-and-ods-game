import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { type MatchStatus, PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("channelPlay", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ datasourceUrl: url });
    const { openLeague, savePicks, leagueTable } = await import("./channelPlay");
    const { userRepository } = await import("../db/repositories/userRepository");

    const NOW = new Date("2026-12-24T12:00:00Z"); // Thursday
    const HOUR = 3_600_000;
    const DAY = 24 * HOUR;
    const SEASON = 20262027;
    const tg = { id: 7_000_000_001, first_name: "Ivan", username: "ivan" };

    let league: { id: string; name: string; chatTitle: string | null; chatUsername: string | null };

    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany(); // first: bet slips of other suites hold matches
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    /** `at` is counted from NOW. */
    const addGame = async (id: number, at: number, { status = "TIMED" as MatchStatus, posted = true, week = 13 } = {}) => {
        const startsAt = new Date(NOW.getTime() + at);
        await db.nhlGame.create({
            data: { id, season: SEASON, gameType: 2, week, gameDate: startsAt, startsAt, status, homeTeamId: 1, awayTeamId: 2, syncedAt: NOW },
        });
        if (posted) await db.channelLeagueGame.create({ data: { leagueId: league.id, gameId: id, day: NOW } });
    };
    const account = () => userRepository.findByTelegramId(String(tg.id));
    const open = async (user = tg) => openLeague(league, user, await account(), NOW);
    const save = async (...gameIds: number[]) =>
        savePicks(league, tg, await account(), gameIds.map((gameId) => ({ gameId, home: 2, away: 1 })), NOW);
    const counts = async () => [
        await db.user.count({ where: { telegramId: { not: null } } }),
        await db.channelLeaguePlayer.count(),
        await db.nhlPrediction.count(),
    ];

    beforeEach(async () => {
        await wipe();
        const ownerId = (await db.user.create({ data: { username: "owner" } })).id;
        league = await db.channelLeague.create({
            data: { ownerId, code: "abcdefghij", name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" },
        });
        await db.nhlTeam.createMany({
            data: [[1, "BOS"], [2, "NYI"]].map(([id, abbrev]) => ({ id: Number(id), name: "T", shortName: "T", abbrev: String(abbrev), logoUrl: "x.svg" })),
        });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("opening creates no account; the first save does, once, also in parallel", async () => {
        await addGame(1, HOUR);
        const first = await open();
        expect(first.joined).toBe(false);
        expect(first.channel).toEqual({ title: "Ice", username: null });
        expect(first.games.map((g) => [g.id, g.home.name, g.away.name, g.pick])).toEqual([[1, "Бостон", "Айлендерс", null]]);
        expect(await counts()).toEqual([0, 0, 0]);

        const all = await Promise.all(Array.from({ length: 5 }, () =>
            savePicks(league, tg, null, [{ gameId: 1, home: 2, away: 1 }], NOW)));
        expect(all).toEqual(Array(5).fill([{ gameId: 1, result: "saved" }]));
        expect(await counts()).toEqual([1, 1, 1]);
        const user = (await account())!;
        expect(user.telegramId).toBe("7000000001");
        expect(user.username).toMatch(/^tg_[0-9a-f]+$/);
        expect((await open()).joined).toBe(true);
    });

    test("a game that is not posted in this league is 'unknown'", async () => {
        await addGame(1, HOUR, { posted: false });
        await db.channelLeagueGame.create({ data: { leagueId: league.id, gameId: 1, selectedAt: NOW } });
        await addGame(2, -HOUR);
        expect(await save(1, 2, 999)).toEqual([
            { gameId: 1, result: "unknown" }, { gameId: 2, result: "closed" }, { gameId: 999, result: "unknown" },
        ]);
        expect(await counts()).toEqual([0, 0, 0]);
    });

    test("one started game does not lose the other picks", async () => {
        await addGame(1, HOUR);
        await addGame(2, -HOUR);
        expect(await save(1, 2)).toEqual([{ gameId: 1, result: "saved" }, { gameId: 2, result: "closed" }]);
        expect(await counts()).toEqual([1, 1, 1]);
        expect((await open()).games.map((g) => g.pick)).toEqual([null, { home: 2, away: 1 }]);
    });

    test("the name is refreshed on opening, and a hidden player stays hidden", async () => {
        await addGame(1, HOUR);
        await save(1);
        await db.channelLeaguePlayer.updateMany({ data: { hidden: true } });
        await open({ ...tg, username: "petr" });
        expect(await db.channelLeaguePlayer.findMany({ select: { name: true, hidden: true } })).toEqual([{ name: "@petr", hidden: true }]);
    });

    test("an account of another channel is not joined by opening", async () => {
        await userRepository.createWithTelegram(String(tg.id), "tg");
        expect((await open()).joined).toBe(false);
        expect(await db.channelLeaguePlayer.count()).toBe(0);
    });

    test("a banned or deleted account is blocked", async () => {
        // Refused by the routes, which find the account here whatever its state.
        for (const data of [{ isBanned: true }, { isDeleted: true }]) {
            await db.user.create({ data: { username: "x", telegramId: String(tg.id), ...data } });
            expect(await account()).toMatchObject(data);
            await db.user.deleteMany({ where: { username: "x" } });
        }
    });

    test("games: open ones, then finished ones of the last 7 days", async () => {
        await addGame(1, 2 * DAY);
        await addGame(2, HOUR);
        await addGame(3, -HOUR, { status: "IN_PLAY" });
        await addGame(4, -2 * HOUR); // the status lags behind the start
        await addGame(5, -6 * DAY, { status: "FINISHED" });
        await addGame(6, -DAY, { status: "FINISHED" });
        await addGame(7, -8 * DAY, { status: "FINISHED" });
        await addGame(8, -2 * DAY, { status: "CANCELED" });
        await addGame(9, -3 * DAY, { status: "POSTPONED" });
        await addGame(10, HOUR, { posted: false });
        expect((await open()).games.map((g) => g.id)).toEqual([4, 3, 2, 1, 6, 8, 9, 5]);
    });

    test("an old Telegram account comes back with its predictions", async () => {
        await addGame(1, HOUR);
        const user = await db.user.create({ data: { username: "old", telegramId: String(tg.id) } });
        await db.nhlPrediction.create({ data: { userId: user.id, gameId: 1, homeScore: 4, awayScore: 3 } });
        expect((await open()).games[0].pick).toEqual({ home: 4, away: 3 });
        await save(1);
        expect(await counts()).toEqual([1, 1, 1]);
    });

    test("table: this week or the season, without user ids", async () => {
        await addGame(1, -DAY, { status: "FINISHED" });
        await addGame(2, -8 * DAY, { status: "FINISHED", week: 12 });
        const user = await db.user.create({ data: { username: "old", telegramId: String(tg.id) } });
        await db.channelLeaguePlayer.create({ data: { leagueId: league.id, userId: user.id, name: "@ivan" } });
        await db.nhlPrediction.createMany({
            data: [1, 2].map((gameId) => ({ userId: user.id, gameId, homeScore: 1, awayScore: 0, pointsAwarded: 3, pointsRule: "exact" })),
        });
        const row = (points: number) => ({ place: 1, name: "@ivan", points, exact: points / 3 });
        expect(await leagueTable(league.id, user, "week", NOW)).toEqual({ rows: [row(3)], me: null, players: 1 });
        expect(await leagueTable(league.id, null, "season", NOW)).toEqual({ rows: [row(6)], me: null, players: 1 });
        // No games in that week.
        expect(await leagueTable(league.id, user, "week", new Date(NOW.getTime() + 30 * DAY)))
            .toEqual({ rows: [], me: null, players: 1 });
    });
});
