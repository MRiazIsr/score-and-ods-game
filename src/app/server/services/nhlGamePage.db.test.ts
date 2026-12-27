import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("page of an NHL game", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { getNhlGamePage } = await import("./nhlGamePage");

    const DAY = 24 * 3_600_000;
    const NOW = Date.now();
    let me: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
    };
    const addUser = async (username: string, over = {}) => (await db.user.create({ data: { username, ...over } })).id;
    const addGame = (id: number, day: number, over: Partial<Prisma.NhlGameUncheckedCreateInput> = {}) => {
        const at = new Date(NOW + day * DAY);
        return db.nhlGame.create({
            data: { id, season: 20262027, gameType: 2, week: 1, gameDate: at, startsAt: at, status: "TIMED", homeTeamId: 1, awayTeamId: 2, syncedAt: at, ...over },
        });
    };
    const done = (home: number, away: number, lastPeriod = "REG") => ({
        status: "FINISHED" as const, homeScore: home, awayScore: away, lastPeriod,
        homeScoreReg: lastPeriod === "REG" ? home : Math.min(home, away), awayScoreReg: lastPeriod === "REG" ? away : Math.min(home, away),
    });

    beforeEach(async () => {
        await wipe();
        me = await addUser("me");
        await db.nhlTeam.createMany({ data: [1, 2, 3].map((id) => ({ id, name: `Team ${id}`, shortName: `T${id}`, abbrev: `N${id}`, logoUrl: "n.svg" })) });
        await addGame(100, 1);
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("an unknown game is null", async () => {
        expect(await getNhlGamePage(5, me)).toBeNull();
    });

    test("the form goes by the final score, newest first, with the way the game ended", async () => {
        await addGame(1, -3, done(4, 3, "OT"));
        await addGame(2, -2, { homeTeamId: 3, awayTeamId: 1, ...done(2, 1, "SO") });
        await addGame(3, -1, { homeTeamId: 1, awayTeamId: 3, ...done(5, 0) });
        const { homeForm, awayForm } = (await getNhlGamePage(100, me))!;
        expect(homeForm.map((f) => [f.opponent, f.isHome, f.result, f.scored, f.conceded, f.decidedBy])).toEqual([
            ["Team 3", true, "W", 5, 0, null],
            ["Team 3", false, "L", 1, 2, "SO"],
            ["Team 2", true, "W", 4, 3, "OT"],
        ]);
        expect(awayForm.map((f) => [f.result, f.decidedBy])).toEqual([["L", "OT"]]);
    });

    test("games between the two teams: of this season, without the game itself, with the final score", async () => {
        await addGame(1, -300, { season: 20252026, ...done(9, 0) });
        await addGame(2, -3, { homeTeamId: 2, awayTeamId: 1, ...done(3, 2, "SO") });
        await addGame(3, -2, { homeTeamId: 1, awayTeamId: 3, ...done(1, 0) });
        await addGame(4, -1, done(6, 1));
        const { h2h } = (await getNhlGamePage(4, me))!;
        expect(h2h.map((m) => [m.id, m.homeTeam.id, m.score.fullTime.home, m.score.fullTime.away])).toEqual([[2, 2, 3, 2]]);
        expect(h2h[0].score.regularTime).toEqual({ home: null, away: null });
    });

    test("an overtime game shows its regulation score and the final one apart", async () => {
        await addGame(1, -1, done(4, 3, "OT"));
        const { match, final } = (await getNhlGamePage(1, me))!;
        expect(match.score.regularTime).toEqual({ home: 3, away: 3 });
        expect(final).toEqual({ home: 4, away: 3, by: "OT" });
    });

    test("the own pick is shown, and the crowd leaves out hidden players", async () => {
        const users = [me, await addUser("a"), await addUser("b"), await addUser("banned", { isBanned: true }), await addUser("deleted", { isDeleted: true })];
        await db.nhlPrediction.createMany({ data: users.map((userId, i) => ({ userId, gameId: 100, homeScore: i < 2 ? 3 : 1, awayScore: 2 })) });
        const { match, crowd } = (await getNhlGamePage(100, me))!;
        expect(match.predictedScore).toEqual({ home: 3, away: 2, isPredicted: true });
        expect(crowd).toEqual([{ score: "3–2", count: 2, pct: 67 }, { score: "1–2", count: 1, pct: 33 }]);
    });
});
