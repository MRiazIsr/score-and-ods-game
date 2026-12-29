import { afterAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { type MatchStatus, PrismaClient } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { changedPicks } from "@/app/tg/picks";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("channelPlay", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { openLeague, savePicks } = await import("./play");
    const { privateLeagueRepository: privateLeagues } = await import("@/app/server/db/repositories/privateLeagueRepository");
    const { channelLeagueOnSite, leagueTable } = await import("@/app/server/modules/leagues/view");
    const { savePrizes } = await import("@/app/server/services/prizes");
    const { userRepository } = await import("@/app/server/db/repositories/userRepository");
    const { nhlRepository } = await import("@/app/server/db/repositories/nhlRepository");
    const { leagueTables } = await import("@/app/server/modules/leagues/table");
    const { forgetTables } = await import("@/app/server/services/tableCache");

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
        if (posted) await db.channelLeagueGame.create({ data: { leagueId: league.id, tournament: "NHL", gameId: id, day: NOW } });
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
        league = await addChannelLeague(db, { ownerId, code: "abcdefghij", name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" });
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
        // Everything the browser gets of a game.
        expect(Object.keys(first.games[0]).sort()).toEqual(["away", "final", "home", "id", "open", "pick", "points", "regulation", "startsAt", "status"]);
        expect(Object.keys(first.games[0].home).sort()).toEqual(["logo", "name"]);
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
        await db.channelLeagueGame.create({ data: { leagueId: league.id, tournament: "NHL", gameId: 1, selectedAt: NOW } });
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

    test("banned and deleted accounts are found by their Telegram id, so the routes can refuse them", async () => {
        for (const data of [{ isBanned: true }, { isDeleted: true }]) {
            await db.user.create({ data: { username: "x", telegramId: String(tg.id), ...data } });
            expect(await account()).toMatchObject(data);
            await db.user.deleteMany({ where: { username: "x" } });
        }
    });

    test("opening writes nothing when the name is the same", async () => {
        await addGame(1, HOUR);
        await save(1);
        const version = () => db.$queryRaw`SELECT xmin::text FROM channel_league_players`;
        const before = await version();
        await open();
        expect(await version()).toEqual(before);
    });

    test("a player sees only the own picks, a stranger sees none", async () => {
        await addGame(1, HOUR);
        const other = { id: 8, first_name: "Petr" };
        await save(1);
        await savePicks(league, other, null, [{ gameId: 1, home: 5, away: 4 }], NOW);
        const otherAccount = await userRepository.findByTelegramId("8");
        expect((await open()).games[0].pick).toEqual({ home: 2, away: 1 });
        expect((await openLeague(league, other, otherAccount, NOW)).games[0].pick).toEqual({ home: 5, away: 4 });
        expect((await openLeague(league, { id: 9, first_name: "New" }, null, NOW)).games[0].pick).toBeNull();
    });

    test("a game posted only in another league is 'unknown' and not listed", async () => {
        await addGame(1, HOUR, { posted: false });
        const ownerId = (await db.user.findUniqueOrThrow({ where: { username: "owner" } })).id;
        const other = await addChannelLeague(db, { ownerId, code: "klmnopqrst", name: "Other", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" });
        await db.channelLeagueGame.create({ data: { leagueId: other.id, tournament: "NHL", gameId: 1, day: NOW } });
        expect((await open()).games).toEqual([]);
        expect(await save(1)).toEqual([{ gameId: 1, result: "unknown" }]);
        expect(await counts()).toEqual([0, 0, 0]);
    });

    test("a player of one channel enters a second one with the same picks", async () => {
        await addGame(1, HOUR);
        await addGame(2, 2 * HOUR);
        await save(1, 2);
        const ownerId = (await db.user.findUniqueOrThrow({ where: { username: "owner" } })).id;
        const second = await addChannelLeague(db, { ownerId, code: "klmnopqrst", name: "Other", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" });
        await db.channelLeagueGame.createMany({ data: [1, 2].map((gameId) => ({ leagueId: second.id, tournament: "NHL", gameId, day: NOW })) });

        const { joined, games } = await openLeague(second, tg, await account(), NOW);
        expect(joined).toBe(false);
        const picks = changedPicks(games, {}, joined, NOW.getTime());
        expect(picks).toHaveLength(2);
        expect((await savePicks(second, tg, await account(), picks, NOW)).map((r) => r.result)).toEqual(["saved", "saved"]);
        for (const { id } of [league, second]) {
            const { rows, players } = await leagueTable(id, await account(), "season", NOW);
            expect([players, rows.map((r) => [r.name, r.mine])]).toEqual([1, [["@ivan", true]]]);
        }
        expect(await counts()).toEqual([1, 2, 2]);
    });

    test("a failure in the middle of a batch still joins the player of the saved picks", async () => {
        await addGame(1, HOUR);
        await addGame(2, HOUR);
        const original = nhlRepository.savePrediction;
        const spy = spyOn(nhlRepository, "savePrediction").mockImplementation(async (...args) => {
            if (args[1] === 2) throw new Error("boom");
            return original(...args);
        });
        try {
            await expect(save(1, 2)).rejects.toThrow("boom");
        } finally {
            spy.mockRestore();
        }
        expect(await counts()).toEqual([1, 1, 1]);
    });

    test("without `now` the clock is read for each pick", async () => {
        await addGame(1, HOUR);
        await addGame(2, 2 * HOUR);
        const original = nhlRepository.savePrediction;
        const spy = spyOn(nhlRepository, "savePrediction").mockImplementation(async (...args) => {
            const result = await original(...args);
            setSystemTime(new Date(NOW.getTime() + 3 * HOUR)); // the second game starts meanwhile
            return result;
        });
        setSystemTime(NOW);
        try {
            const picks = [1, 2].map((gameId) => ({ gameId, home: 2, away: 1 }));
            expect(await savePicks(league, tg, null, picks)).toEqual([{ gameId: 1, result: "saved" }, { gameId: 2, result: "closed" }]);
        } finally {
            setSystemTime();
            spy.mockRestore();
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

    test("table of the mini app: 20 places, the one on the prize place from the bottom and the own row", async () => {
        await addGame(1, -DAY, { status: "FINISHED" });
        const ids = Array.from({ length: 25 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
        await db.user.createMany({ data: ids.map((id, i) => ({ id, username: `p${i}` })) });
        await db.channelLeaguePlayer.createMany({
            data: ids.map((userId, i) => ({ leagueId: league.id, userId, name: `p${i}`, joinedAt: new Date(NOW.getTime() + i * 1000) })),
        });
        // Places 23 and 24 are equal in everything.
        const points = (i: number) => (i < 22 ? 40 - i : i < 24 ? 5 : 1);
        await db.nhlPrediction.createMany({ data: ids.map((userId, i) => ({ userId, gameId: 1, homeScore: 1, awayScore: 0, pointsAwarded: points(i) })) });
        const { ownerId } = await db.channelLeague.findUniqueOrThrow({ where: { id: league.id } });
        expect(await savePrizes(league.id, ownerId, { kind: "SEASON", tournament: "NHL", rows: [], bottom: { place: 1, text: "candy" } }, NOW)).toBeNull();

        const of = async (i: number) => {
            const table = await leagueTable(league.id, await db.user.findUniqueOrThrow({ where: { id: ids[i] } }), "season", NOW);
            expect(table.rows).toHaveLength(20);
            return { mine: table.rows.filter((r) => r.mine).map((r) => r.name), below: table.below.map((r) => [r.place, r.name, r.mine]) };
        };
        expect(await of(1)).toEqual({ mine: ["p1"], below: [["25", "p24", false]] });
        expect(await of(23)).toEqual({ mine: [], below: [["23–24", "p23", true], ["25", "p24", false]] });
        expect(await of(21)).toEqual({ mine: [], below: [["22", "p21", true], ["25", "p24", false]] });
        // On the place from the bottom: once, with the one number.
        expect(await of(24)).toEqual({ mine: [], below: [["25", "p24", true]] });
        // The week has no prizes, so no row for the last place.
        expect((await leagueTable(league.id, null, "week", NOW)).below).toEqual([]);
    });

    test("table: read once for all in 30 seconds, and again after an error or after hiding", async () => {
        await addGame(1, HOUR);
        await save(1);
        const ann = await account();
        const of = async (ms: number, user = ann) => (await leagueTable(league.id, user, "season", new Date(NOW.getTime() + ms))).rows;
        const query = spyOn(leagueTables, "table");
        try {
            query.mockRejectedValueOnce(new Error("boom"));
            await expect(of(0)).rejects.toThrow("boom");
            expect((await Promise.all([of(0), of(0, null)])).map(([row]) => row.mine)).toEqual([true, false]);
            await of(29_999);
            expect(query).toHaveBeenCalledTimes(2);
            await of(30_000);
            expect(query).toHaveBeenCalledTimes(3);

            await db.channelLeaguePlayer.updateMany({ data: { hidden: true } });
            forgetTables(league.id);
            expect(await leagueTable(league.id, ann, "season", new Date(NOW.getTime() + 30_000))).toEqual({ rows: [], below: [], players: 0 });
        } finally {
            query.mockRestore();
        }
    });

    test("the site has the same table as the mini app, and the games a member can still predict", async () => {
        await addGame(1, -DAY, { status: "FINISHED" });
        await addGame(2, HOUR);
        await addGame(3, HOUR, { posted: false });
        await save(2);
        const member = (await db.user.create({ data: { username: "bob", usernameChosenAt: NOW } })).id;
        await db.privateLeagueMember.create({ data: { leagueId: league.id, userId: member } });
        await db.nhlPrediction.create({ data: { userId: member, gameId: 1, homeScore: 2, awayScore: 1, pointsAwarded: 2, pointsRule: "goalDiff" } });
        for (const period of ["week", "season", "all"] as const) {
            const site = await channelLeagueOnSite(league, member, period, NOW);
            const app = await leagueTable(league.id, await account(), period, NOW);
            expect(site.entries.map((e) => [e.tag, e.points])).toEqual(app.rows.map((r) => [r.name, r.points]));
            expect(site.entries.map((e) => [e.tag, e.points, e.predictedDifference])).toEqual([["bob", 2, 1], ["@ivan", 0, 0]]);
            expect([site.players, app.players, site.below]).toEqual([2, 2, null]);
            expect(site.games.map((g) => [g.id, g.pick])).toEqual([[2, null]]);
        }
    });

    test("table: this week or the season, without user ids", async () => {
        await addGame(1, -DAY, { status: "FINISHED" });
        await addGame(2, -8 * DAY, { status: "FINISHED", week: 12 });
        const user = await db.user.create({ data: { username: "old", telegramId: String(tg.id) } });
        await db.channelLeaguePlayer.create({ data: { leagueId: league.id, userId: user.id, name: "@ivan" } });
        await db.nhlPrediction.createMany({
            data: [1, 2].map((gameId) => ({ userId: user.id, gameId, homeScore: 1, awayScore: 0, pointsAwarded: 3, pointsRule: "exact" })),
        });
        const row = (points: number, mine = true) => ({ place: "1", name: "@ivan", points, exact: points / 3, mine });
        expect(await leagueTable(league.id, user, "week", NOW)).toEqual({ rows: [row(3)], below: [], players: 1 });
        expect(await leagueTable(league.id, null, "season", NOW)).toEqual({ rows: [row(6, false)], below: [], players: 1 });
        // No games in that week.
        expect(await leagueTable(league.id, user, "week", new Date(NOW.getTime() + 30 * DAY)))
            .toEqual({ rows: [], below: [], players: 1 });
    });

    test("football: listed, saved and counted like the NHL, until the tournament leaves the league", async () => {
        await db.competition.create({ data: { id: 2021, code: "PL", name: "PL", type: "LEAGUE" } });
        const { id: seasonId } = await db.season.create({ data: { competitionId: 2021, year: 2026 } });
        await db.competition.update({ where: { id: 2021 }, data: { activeSeasonId: seasonId } });
        await db.team.createMany({ data: [{ id: 1, name: "Arsenal" }, { id: 2, name: "Chelsea" }] });
        const addMatch = async (id: number, at: number, posted = true) => {
            await db.match.create({ data: { id, competitionId: 2021, seasonId, homeTeamId: 1, awayTeamId: 2, utcDate: new Date(NOW.getTime() + at), status: "TIMED" } });
            if (posted) await db.channelLeagueGame.create({ data: { leagueId: league.id, tournament: "PL", gameId: id, day: NOW } });
        };
        await addMatch(537, 2 * HOUR);
        await addMatch(538, 2 * HOUR, false);
        await addMatch(539, -HOUR);
        await addGame(1, HOUR);
        const ownerId = (await db.channelLeague.findUniqueOrThrow({ where: { id: league.id } })).ownerId;
        const choose = async (tournaments: TournamentCode[]) => {
            expect(await privateLeagues.setTournaments(league.id, ownerId, tournaments)).toBe(true);
            league = { ...league, tournaments };
            forgetTables(league.id);
        };
        await choose(["PL", "NHL"]);

        expect((await open()).games.map((g) => [g.id, g.home.name, g.tournament])).toEqual([[-539, "Arsenal", "Premier League"], [1, "Бостон", "NHL"], [-537, "Arsenal", "Premier League"]]);
        expect((await save(-537, 1, -538, -539, 537)).map((r) => r.result)).toEqual(["saved", "saved", "unknown", "closed", "unknown"]);
        await db.match.update({ where: { id: 537 }, data: { status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1 } });
        await db.userPrediction.updateMany({ data: { pointsAwarded: 3, pointsRule: "exact" } });
        const points = async () => (await leagueTable(league.id, null, "season", NOW)).rows.map((r) => [r.name, r.points]);
        expect(await points()).toEqual([["@ivan", 3]]);

        await choose(["NHL"]);
        expect((await open()).games.map((g) => [g.id, g.tournament])).toEqual([[1, undefined]]);
        expect(await points()).toEqual([["@ivan", 0]]);
        await choose(["PL"]);
        expect(await points()).toEqual([["@ivan", 3]]);
    });
});
