import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("the table of a league with players of a widget", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { leagueTable, tableOnSite } = await import("@/app/server/modules/leagues/view");
    const { forgetTables } = await import("./tableCache");
    const { privateLeagueRepository: leagues } = await import("../db/repositories/privateLeagueRepository");
    const { predictionRepository } = await import("../db/repositories/predictionRepository");
    const { nhlRepository } = await import("../db/repositories/nhlRepository");
    const { userRepository } = await import("../db/repositories/userRepository");
    const { prizeRepository } = await import("../db/repositories/prizeRepository");

    const PL = 2021;
    const NOW = new Date("2026-12-26T12:00:00Z"); // Saturday
    /** Monday in UTC, still Sunday for the NHL. */
    const NIGHT = new Date("2026-12-28T03:00:00Z");
    let anna: string, boris: string, league: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addUser = async (username: string) => (await db.user.create({ data: { username, usernameChosenAt: NOW } })).id;
    const addGame = async (id: number, season: number, week: number, day: string, picks: [string, number, number][]) => {
        await db.nhlGame.create({
            data: {
                id, season, week, gameType: 2, gameDate: new Date(day), startsAt: new Date(day), status: "FINISHED", homeTeamId: 1, awayTeamId: 2,
                homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3, lastPeriod: "OT", syncedAt: NOW,
            },
        });
        await db.nhlPrediction.createMany({ data: picks.map(([userId, homeScore, awayScore]) => ({ userId, gameId: id, homeScore, awayScore })) });
    };
    const addMatch = async (id: number, seasonId: string, at: string, picks: [string, number, number][]) => {
        await db.match.create({
            data: { id, competitionId: PL, seasonId, homeTeamId: 1, awayTeamId: 2, utcDate: new Date(at), status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1 },
        });
        for (const [userId, home, away] of picks) await predictionRepository.upsert(userId, id, home, away);
        await predictionRepository.reconcilePointsForFinishedMatch(id, 2, 1);
    };
    const points = (entries: { userId: string; points: number }[]) => entries.map((e) => [e.userId, e.points]);

    beforeEach(async () => {
        await wipe();
        [anna, boris] = [await addUser("anna"), await addUser("boris")];
        await db.competition.create({ data: { id: PL, code: "PL", name: "PL", type: "LEAGUE" } });
        const [old, season] = [2025, 2026].map((year) => ({ competitionId: PL, year }));
        const { id: before } = await db.season.create({ data: old });
        const { id: current } = await db.season.create({ data: season });
        await db.competition.update({ where: { id: PL }, data: { activeSeasonId: current } });
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: "T", logoUrl: "t.svg" })) });
        await addMatch(1, current, "2026-12-26T12:00:00Z", [[anna, 2, 1]]);
        await addMatch(2, current, "2026-12-28T01:00:00Z", [[boris, 1, 0]]); // already the next week in UTC
        await addMatch(3, before, "2025-12-26T12:00:00Z", [[anna, 2, 1]]);
        await addGame(1, 20262027, 13, "2026-12-26", [[boris, 2, 2], [await addUser("stranger"), 3, 3]]); // a stranger is in no table
        await addGame(2, 20262027, 12, "2026-12-19", [[boris, 3, 3]]);
        await addGame(3, 20252026, 13, "2025-12-26", [[boris, 3, 3]]);
        for (const season of [20262027, 20252026]) await nhlRepository.scoreFinished(season);

        league = (await leagues.create(anna, "Friday", ["PL", "NHL"]))!.id;
        await db.privateLeagueMember.create({ data: { leagueId: league, userId: boris } });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("the points of the owner count in this league only, for its table and its prizes, until ours are back", async () => {
        const other = (await leagues.create(boris, "Other", ["PL", "NHL"]))!.id;
        const season = async (id = league) => {
            forgetTables(id);
            return points((await tableOnSite(id, anna, "season", NOW)).entries);
        };
        const week = async () => points(await prizeRepository.ranking(league, (await prizeRepository.league(league))!, { from: "2026-12-21", to: "2026-12-27" }));
        const ours = [[boris, 7], [anna, 3]];
        expect(await season()).toEqual(ours);
        expect(await week()).toEqual([[anna, 3], [boris, 2]]);
        expect(await leagues.setRules(league, boris, { exact: 10, goalDiff: 1, outcome: 0 })).toBe(false);
        expect(await season()).toEqual(ours);

        expect(await leagues.setRules(league, anna, { exact: 10, goalDiff: 1, outcome: 0 })).toBe(true);
        expect(await season()).toEqual([[boris, 12], [anna, 10]]);
        expect(await week()).toEqual([[anna, 10], [boris, 1]]);
        expect(await season(other)).toEqual([[boris, 7]]);
        expect((await leagues.findForMember(league, boris))!.rules.points).toEqual({ exact: 10, goalDiff: 1, outcome: 0 });

        expect(await leagues.setRules(league, anna, null)).toBe(true);
        expect(await season()).toEqual(ours);
        await db.privateLeague.update({ where: { id: league }, data: { scoring: { module: "gone" } } });
        expect(await season()).toEqual(ours);
    });

    test("points and places of each period, of one tournament and of their sum", async () => {
        const [a, b] = [anna, boris];
        const EXPECTED = [
            [NOW, "week", undefined, [[a, 3], [b, 2]]], [NOW, "week", "PL", [[a, 3], [b, 0]]], [NOW, "week", "NHL", [[b, 2], [a, 0]]],
            [NOW, "season", undefined, [[b, 7], [a, 3]]], [NOW, "season", "PL", [[a, 3], [b, 2]]], [NOW, "season", "NHL", [[b, 5], [a, 0]]],
            [NOW, "all", undefined, [[b, 10], [a, 6]]], [NOW, "all", "PL", [[a, 6], [b, 2]]], [NOW, "all", "NHL", [[b, 8], [a, 0]]],
            // The new week of football has begun, that of the NHL has not.
            [NIGHT, "week", undefined, [[b, 4], [a, 0]]], [NIGHT, "week", "PL", [[b, 2], [a, 0]]], [NIGHT, "week", "NHL", [[b, 2], [a, 0]]],
        ] as const;
        for (const [now, period, only, expected] of EXPECTED) {
            forgetTables(league);
            const { entries } = await tableOnSite(league, anna, period, now, only);
            expect([now, period, only, points(entries)]).toEqual([now, period, only, expected]);
        }
    });

    test("has the players of the widget, and says who is who", async () => {
        const mark = await userRepository.createWidgetPlayer({ leagueId: league, keyHash: "k", username: "mark77", name: "Mark", email: null });
        if (mark === "taken") throw new Error();
        await db.nhlPrediction.create({ data: { userId: mark.id, gameId: 1, homeScore: 3, awayScore: 3 } });
        await db.nhlPrediction.create({ data: { userId: mark.id, gameId: 2, homeScore: 3, awayScore: 3 } });
        await nhlRepository.scoreFinished(20262027);
        forgetTables(league);
        const table = await leagueTable(league, mark, "season", NOW);
        expect(table.rows.map((r) => [r.name, r.points, r.mine])).toEqual([["@boris", 7, false], ["Mark @mark77", 6, true], ["@anna", 3, false]]);
        expect(table.players).toBe(3);
    });

    test("a tournament without a season gives zeros", async () => {
        await leagues.setTournaments(league, anna, ["CL"]);
        forgetTables(league);
        expect((await tableOnSite(league, anna, "season", NOW)).entries.map((e) => e.points)).toEqual([0, 0]);
    });
});
