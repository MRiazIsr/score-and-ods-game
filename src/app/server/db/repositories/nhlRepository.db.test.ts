import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { NhlGameRow } from "@/app/server/modules/nhl/types";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("nhlRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { nhlRepository: nhl } = await import("./nhlRepository");
    const { userRepository } = await import("./userRepository");
    const { RULES_VERSION } = await import("@/app/server/modules/scoring/standard");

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
        await db.user.deleteMany(); // first: bet slips of other suites hold matches
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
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

    test("equal predictions are scored together, and a second run writes nothing", async () => {
        const players = [user, await addUser("u2"), await addUser("u3"), await addUser("u4")];
        await save([game(1)]);
        for (const u of players.slice(0, 3)) await nhl.savePrediction(u, 1, 3, 2, NOW);
        await nhl.savePrediction(players[3], 1, 0, 0, NOW);
        await save([game(1, { status: "FINISHED", homeScore: 3, awayScore: 2, homeScoreReg: 3, awayScoreReg: 2, lastPeriod: "REG" })]);
        expect(await nhl.scoreFinished(SEASON)).toBe(4);
        expect(await Promise.all(players.map((u) => points(u)))).toEqual([3, 3, 3, 0]);
        expect(await nhl.scoreFinished(SEASON)).toBe(0);
    });

    test("equal predictions of two games with different results get their own points", async () => {
        const regulation = (id: number, home: number, away: number) =>
            game(id, { status: "FINISHED", homeScore: home, awayScore: away, homeScoreReg: home, awayScoreReg: away, lastPeriod: "REG" });
        const other = await addUser("u2");
        await save([game(1), game(2)]);
        for (const u of [user, other]) for (const id of [1, 2]) await nhl.savePrediction(u, id, 3, 2, NOW);
        await save([regulation(1, 3, 2), regulation(2, 0, 1)]);
        expect(await nhl.scoreFinished(SEASON)).toBe(4);
        const awarded = await db.nhlPrediction.findMany({ orderBy: [{ gameId: "asc" }, { userId: "asc" }] });
        expect(awarded.map((p) => [p.gameId, p.pointsAwarded, p.pointsRule, p.scoredActualHome, p.scoredActualAway])).toEqual([
            [1, 3, "exact", 3, 2], [1, 3, "exact", 3, 2], [2, 0, "miss", 0, 1], [2, 0, "miss", 0, 1],
        ]);
    });

    test("a prediction scored by older rules is scored again", async () => {
        await save([game(1)]);
        await nhl.savePrediction(user, 1, 2, 2, NOW);
        await save([game(1, overtime(4, 3))]);
        await nhl.scoreFinished(SEASON);
        await db.nhlPrediction.updateMany({ data: { pointsAwarded: 7, rulesVersion: RULES_VERSION - 1 } });
        expect(await nhl.scoreFinished(SEASON)).toBe(1);
        expect(await db.nhlPrediction.findFirst()).toMatchObject({ pointsAwarded: 2, rulesVersion: RULES_VERSION });
        expect(await nhl.scoreFinished(SEASON)).toBe(0);
    });

    test("a corrected score is scored again", async () => {
        const players = [user, await addUser("u2"), await addUser("u3"), await addUser("u4")];
        await save([game(1)]);
        for (const u of players.slice(0, 3)) await nhl.savePrediction(u, 1, 3, 2, NOW);
        await nhl.savePrediction(players[3], 1, 0, 0, NOW);
        const regulation = (home: number, away: number) =>
            save([game(1, { status: "FINISHED", homeScore: home, awayScore: away, homeScoreReg: home, awayScoreReg: away, lastPeriod: "REG" })]);
        await regulation(3, 2);
        await nhl.scoreFinished(SEASON);
        await regulation(2, 2);
        expect(await nhl.scoreFinished(SEASON)).toBe(4);
        expect(await Promise.all(players.map((u) => points(u)))).toEqual([0, 0, 0, 2]);
    });

    test("a Telegram-only account is not in the site's table", async () => {
        const email = await addUser("email", { email: "e@example.com", usernameChosenAt: NOW });
        const google = await addUser("google", { googleId: "g1", usernameChosenAt: NOW });
        const telegram = await addUser("telegram", { telegramId: "1", usernameChosenAt: NOW });
        const both = await addUser("both", { telegramId: "2", email: "b@example.com", usernameChosenAt: NOW });
        await save([game(1)]);
        for (const u of [email, google, telegram, both]) await nhl.savePrediction(u, 1, 3, 2, NOW);
        await save([game(1, overtime(4, 3))]);
        expect((await nhl.scoreboardRows({ season: SEASON })).map((r) => r.userId).sort()).toEqual([email, google, both].sort());

        // A football prediction is what would list an account without a chosen username.
        await db.user.update({ where: { id: telegram }, data: { usernameChosenAt: null } });
        await db.competition.create({ data: { id: 1, code: "PL", name: "PL", type: "LEAGUE" } });
        const { id: seasonId } = await db.season.create({ data: { competitionId: 1, year: 2026 } });
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        await db.match.create({ data: { id: 1, competitionId: 1, seasonId, homeTeamId: 1, awayTeamId: 2, utcDate: START, status: "TIMED" } });
        await db.userPrediction.create({ data: { userId: telegram, matchId: 1, homeScore: 1, awayScore: 0 } });
        const ids = async (opts?: { siteOnly?: boolean }) =>
            (await userRepository.findAllForLeaderboard([email, google, telegram, both], opts)).map((u) => u.id).sort();
        expect(await ids({ siteOnly: true })).toEqual([email, google, both].sort());
        expect(await ids()).toEqual([email, google, telegram, both].sort());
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

    test("counts the games and the points of one season, without the cancelled games", async () => {
        await save([game(1), game(2), game(3, { status: "CANCELED" }), game(4, { season: 20252026 })]);
        for (const id of [1, 4]) await nhl.savePrediction(user, id, 3, 3, NOW);
        await save([game(1, overtime(4, 3)), game(4, { season: 20252026, ...overtime(4, 3) })]);
        await nhl.scoreFinished(SEASON);
        await nhl.scoreFinished(20252026);
        expect(await nhl.countGames(SEASON)).toBe(2);
        expect(await nhl.points(user, { season: SEASON })).toBe(3);
        expect(await nhl.points(user)).toBe(6);
    });
});
