import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaClient } from "@prisma/client";
import type { NhlGameRow } from "@/app/server/modules/nhl/types";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("nhlRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ datasourceUrl: url });
    const { nhlRepository: nhl } = await import("./nhlRepository");

    const NOW = new Date("2026-12-26T12:00:00Z");
    const START = new Date("2026-12-27T00:00:00Z");
    const SEASON = 20262027;
    const teams = [
        { id: 6, name: "Boston Bruins", shortName: "Bruins", abbrev: "BOS", logoUrl: "b.svg" },
        { id: 2, name: "New York Islanders", shortName: "Islanders", abbrev: "NYI", logoUrl: "i.svg" },
    ];
    const game = (id: number, over: Partial<NhlGameRow> = {}): NhlGameRow => ({
        id, season: SEASON, gameType: 2, week: 13, gameDate: "2026-12-26", startsAt: START, status: "TIMED", homeTeamId: 6, awayTeamId: 2,
        homeScore: null, awayScore: null, homeScoreReg: null, awayScoreReg: null, lastPeriod: null, ...over,
    });
    const overtime = (home: number, away: number): Partial<NhlGameRow> => ({
        status: "FINISHED", homeScore: home, awayScore: away, homeScoreReg: Math.min(home, away), awayScoreReg: Math.min(home, away), lastPeriod: "OT",
    });
    const save = (games: NhlGameRow[], now = NOW) => nhl.save(teams, games, now);
    const status = async (id: number) => (await db.nhlGame.findUniqueOrThrow({ where: { id } })).status as string;
    const addUser = async (username: string, over = {}) => (await db.user.create({ data: { username, ...over } })).id;
    const points = async (userId = user) => (await db.nhlPrediction.findFirstOrThrow({ where: { userId } })).pointsAwarded;
    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany();
    };
    let user: string;

    beforeEach(async () => {
        await wipe();
        user = await addUser("u1");
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("saving the same games twice changes nothing but the sync time", async () => {
        const later = new Date("2026-12-26T13:00:00Z");
        const stored = async () => (await db.nhlGame.findMany({ orderBy: { id: "asc" } })).map((g) => ({ ...g, updatedAt: null, syncedAt: null }));
        await save([game(1), game(2, overtime(4, 3))]);
        const before = await stored();
        expect(await nhl.oldestSync(SEASON)).toEqual(NOW);
        await save([game(1), game(2, overtime(4, 3))], later);
        expect(await stored()).toEqual(before);
        expect(await nhl.oldestSync(SEASON)).toEqual(later);
    });

    test("the current season is the newest one, and cancelled games do not make it look old", async () => {
        expect(await nhl.currentSeason()).toBeNull();
        expect(await nhl.oldestSync(SEASON)).toBeNull();
        await save([game(1, { season: 20252026 }), game(2, { status: "CANCELED" })], new Date("2026-12-01T00:00:00Z"));
        await save([game(3)]);
        expect(await nhl.currentSeason()).toBe(SEASON);
        expect(await nhl.oldestSync(SEASON)).toEqual(NOW);
    });

    test("weeks come in order with their Monday", async () => {
        await save([game(1, { week: 14, gameDate: "2027-01-03" }), game(2, { gameDate: "2026-12-27" }), game(3, { gameDate: "2026-12-26" }), game(4, { season: 20252026, week: 5 })]);
        expect(await nhl.weeks(SEASON)).toEqual([{ week: 13, start: "2026-12-21" }, { week: 14, start: "2026-12-28" }]);
    });

    test("a pick is saved and changed until the start", async () => {
        await save([game(1)]);
        expect(await nhl.savePrediction(user, 1, 3, 2, NOW)).toBe("saved");
        expect(await nhl.savePrediction(user, 1, 2, 2, new Date(START.getTime() - 1))).toBe("saved");
        expect(await db.nhlPrediction.findMany({ select: { homeScore: true, awayScore: true } })).toEqual([{ homeScore: 2, awayScore: 2 }]);
    });

    test("a pick is refused once the start time has come, whatever the status says", async () => {
        await save([game(1)]);
        expect(await nhl.savePrediction(user, 1, 3, 2, START)).toBe("closed");
        expect(await db.nhlPrediction.count()).toBe(0);
    });

    test("a pick is refused for a finished, cancelled or postponed game, and for an unknown one", async () => {
        await save([game(1, overtime(4, 3)), game(2, { status: "CANCELED" }), game(3, { status: "POSTPONED" })]);
        for (const id of [1, 2, 3]) expect(await nhl.savePrediction(user, id, 1, 0, NOW)).toBe("closed");
        expect(await nhl.savePrediction(user, 99, 1, 0, NOW)).toBe("unknown");
    });

    test("overtime counts as a draw", async () => {
        const other = await addUser("u2");
        await save([game(1)]);
        await nhl.savePrediction(user, 1, 2, 2, NOW);
        await nhl.savePrediction(other, 1, 4, 3, NOW);
        await save([game(1, overtime(4, 3))]);
        expect(await nhl.scoreFinished(SEASON)).toBe(2);
        expect([await points(user), await points(other)]).toEqual([2, 0]);
    });

    test("points follow a corrected score, and a second run writes nothing", async () => {
        await save([game(1), game(2)]);
        await nhl.savePrediction(user, 1, 3, 3, NOW);
        expect(await nhl.scoreFinished(SEASON)).toBe(0);
        await save([game(1, overtime(4, 3))]);
        expect(await nhl.scoreFinished(SEASON)).toBe(1);
        expect(await nhl.scoreFinished(SEASON)).toBe(0);
        await save([game(1, overtime(3, 2))]);
        expect(await nhl.scoreFinished(SEASON)).toBe(1);
        expect(await points()).toBe(2);
    });

    test("only games that have not started are cancelled", async () => {
        await save([
            game(1), game(2, { status: "SCHEDULED" }), game(3, { status: "POSTPONED" }), game(4),
            game(5, { status: "IN_PLAY" }), game(6, overtime(4, 3)), game(7, { season: 20252026 }),
        ]);
        expect(await nhl.cancelMissing(SEASON, [4])).toBe(3);
        expect(await Promise.all([1, 2, 3, 4, 5, 6, 7].map(status))).toEqual([
            "CANCELED", "CANCELED", "CANCELED", "TIMED", "IN_PLAY", "FINISHED", "TIMED",
        ]);
        await save([game(1)]); // it is back in the schedule
        expect(await status(1)).toBe("TIMED");
    });

    test("a week shows only the player's own pick, soonest game first", async () => {
        const other = await addUser("u2");
        await save([game(1, { startsAt: new Date("2026-12-27T03:00:00Z") }), game(2), game(3, { week: 14 })]);
        await nhl.savePrediction(user, 1, 3, 2, NOW);
        await nhl.savePrediction(other, 1, 0, 5, NOW);
        await nhl.savePrediction(other, 2, 0, 5, NOW);
        const games = await nhl.findWeek(SEASON, 13, user);
        expect(games.map((g) => [g.id, g.homeTeam.shortName, g.predictions.map((p) => p.homeScore)])).toEqual([[2, "Bruins", []], [1, "Bruins", [3]]]);
    });

    test("the table takes finished games of the season or the week, without banned and deleted players", async () => {
        const banned = await addUser("banned", { isBanned: true });
        const deleted = await addUser("deleted", { isDeleted: true });
        await save([game(1), game(2, { week: 12 }), game(3), game(4, { season: 20252026 })]);
        for (const id of [1, 2, 3, 4]) for (const u of [user, banned, deleted]) await nhl.savePrediction(u, id, id, 0, NOW);
        await save([game(1, overtime(4, 3)), game(2, { week: 12, ...overtime(2, 1) }), game(4, { season: 20252026, ...overtime(2, 1) })]);
        const row = (home: number, reg: number) => ({ userId: user, predicted: { home, away: 0 }, actual: { home: reg, away: reg }, pointsAwarded: null });
        expect(await nhl.scoreboardRows({ season: SEASON })).toEqual(expect.arrayContaining([row(1, 3), row(2, 1)]));
        expect(await nhl.scoreboardRows({ season: SEASON })).toHaveLength(2);
        expect(await nhl.scoreboardRows({ season: SEASON, week: 13 })).toEqual([row(1, 3)]);
        expect(await nhl.scoreboardRows({})).toHaveLength(3); // every season
        expect(await nhl.scoreboardRows({ userIds: [banned] })).toEqual([]);
    });
});
