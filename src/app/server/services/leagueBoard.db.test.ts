import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("leagueBoard", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { leagueEntries, nhlEntries } = await import("./leagueBoard");

    const PL = 2021;
    const NOW = new Date("2026-12-26T12:00:00Z");
    let anna: string, boris: string, stranger: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addUser = async (username: string) => (await db.user.create({ data: { username, usernameChosenAt: NOW } })).id;
    const addGame = async (id: number, season: number, week: number, gameDate: string, picks: [string, number, number][]) => {
        await db.nhlGame.create({
            data: {
                id, season, week, gameType: 2, gameDate: new Date(gameDate), startsAt: new Date(gameDate), status: "FINISHED", homeTeamId: 1, awayTeamId: 2,
                homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3, lastPeriod: "OT", syncedAt: NOW,
            },
        });
        await db.nhlPrediction.createMany({ data: picks.map(([userId, homeScore, awayScore]) => ({ userId, gameId: id, homeScore, awayScore })) });
    };
    const points = (entries: { userId: string; points: number }[]) => entries.map((e) => [e.userId, e.points]);

    beforeEach(async () => {
        await wipe();
        [anna, boris, stranger] = [await addUser("anna"), await addUser("boris"), await addUser("stranger")];
        await db.competition.create({ data: { id: PL, code: "PL", name: "PL", type: "LEAGUE" } });
        const season = await db.season.create({ data: { competitionId: PL, year: 2026 } });
        await db.competition.update({ where: { id: PL }, data: { activeSeasonId: season.id } });
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        await db.match.create({
            data: { id: 1, competitionId: PL, seasonId: season.id, homeTeamId: 1, awayTeamId: 2, utcDate: NOW, status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1 },
        });
        await db.userPrediction.create({ data: { userId: anna, matchId: 1, homeScore: 2, awayScore: 1 } }); // 3 points
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: "T", logoUrl: "t.svg" })) });
        await addGame(1, 20262027, 13, "2026-12-26", [[boris, 2, 2], [stranger, 3, 3]]); // 2 and 3 points
        await addGame(2, 20262027, 12, "2026-12-19", [[boris, 3, 3]]); // 3 points
        await addGame(3, 20252026, 13, "2025-12-26", [[boris, 3, 3]]); // 3 points
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("sums football and NHL for the members only", async () => {
        const members = [anna, boris];
        expect(points(await leagueEntries(["PL"], "season", members, NOW))).toEqual([[anna, 3], [boris, 0]]);
        expect(points(await leagueEntries(["NHL"], "season", members, NOW))).toEqual([[boris, 5], [anna, 0]]);
        expect(points(await leagueEntries(["PL", "NHL"], "season", members, NOW))).toEqual([[boris, 5], [anna, 3]]);
    });

    test("NHL counts this week, this season or every season", async () => {
        const of = async (period: "week" | "season" | "all", now = NOW) => (await nhlEntries(period, [boris], now))[0].points;
        expect([await of("week"), await of("season"), await of("all")]).toEqual([2, 5, 8]);
        expect(await of("week", new Date("2027-02-10T12:00:00Z"))).toBe(0); // a week without games
    });

    test("players who came through a Telegram channel alone are not in the NHL table, members with an email or Google are", async () => {
        await db.user.update({ where: { id: stranger }, data: { telegramId: "1" } });
        await db.user.update({ where: { id: anna }, data: { telegramId: "2", email: "anna@example.com" } });
        await db.user.update({ where: { id: boris }, data: { telegramId: "3", googleId: "g3" } });
        const table = [[boris, 5], [anna, 0]];
        expect(points(await nhlEntries("season", undefined, NOW))).toEqual(table);
        expect(points(await leagueEntries(["NHL"], "season", [anna, boris], NOW))).toEqual(table);
    });

    test("a tournament without a season does not break the sum", async () => {
        expect(points(await leagueEntries(["PL", "CL"], "season", [anna, boris], NOW))).toEqual([[anna, 3], [boris, 0]]);
        await db.nhlGame.deleteMany();
        expect(points(await leagueEntries(["NHL"], "season", [anna], NOW))).toEqual([[anna, 0]]);
    });
});
