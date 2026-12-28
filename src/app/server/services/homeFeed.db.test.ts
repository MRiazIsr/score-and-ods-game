import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type MatchStatus } from "@prisma/client";
import type { MatchView } from "@/app/server/services/matchView";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("home page", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { getHomeFeed } = await import("./homeFeed");
    const { DashboardService } = await import("./auth/DashboardService");

    const NOW = new Date("2026-12-26T12:00:00Z"); // a Saturday
    const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);
    const PL = 2021;
    let me: string, other: string, season: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addMatch = (id: number, at: number, status: MatchStatus = "TIMED", [homeTeamId, awayTeamId] = [1, 2]) =>
        db.match.create({ data: { id, competitionId: PL, seasonId: season, homeTeamId, awayTeamId, utcDate: hours(at), status, homeScoreFt: 2, awayScoreFt: 1 } });
    const addGame = (id: number, at: number, status: MatchStatus = "TIMED", [homeTeamId, awayTeamId] = [1, 2]) =>
        db.nhlGame.create({
            data: { id, season: 20262027, gameType: 2, week: 13, gameDate: hours(at), startsAt: hours(at), status, homeTeamId, awayTeamId, syncedAt: NOW, homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3, lastPeriod: "OT" },
        });
    const prefer = (data: { hiddenTournaments?: string[]; favoriteTeamIds?: number[]; favoriteNhlTeamIds?: number[] }) => db.user.update({ where: { id: me }, data });
    const ids = (items: MatchView[]) => items.map((i) => `${i.sport[0]}${i.id}`);

    beforeEach(async () => {
        await wipe();
        me = (await db.user.create({ data: { username: "me" } })).id;
        other = (await db.user.create({ data: { username: "other" } })).id;
        await db.competition.create({ data: { id: PL, code: "PL", name: "PL", type: "LEAGUE" } });
        season = (await db.season.create({ data: { competitionId: PL, year: 2026 } })).id;
        await db.competition.update({ where: { id: PL }, data: { activeSeasonId: season } });
        await db.team.createMany({ data: [1, 2, 3, 4].map((id) => ({ id, name: `T${id}` })) });
        await db.nhlTeam.createMany({ data: [1, 2, 3, 4].map((id) => ({ id, name: `N${id}`, shortName: `N${id}`, abbrev: "N", logoUrl: "n.svg" })) });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("many NHL games do not push football out", async () => {
        for (let i = 1; i <= 8; i++) await addGame(i, i);
        await addMatch(1, 100);
        expect(ids((await getHomeFeed(me, NOW)).upcoming)).toEqual(["h1", "h2", "h3", "h4", "h5", "f1"]);
    });

    test("with NHL off only the games of the favourite team are left", async () => {
        await addGame(1, 1);
        await addGame(2, 2, "TIMED", [3, 4]);
        await addGame(3, 3, "TIMED", [1, 4]);
        await addMatch(1, 1);
        await prefer({ hiddenTournaments: ["NHL"], favoriteNhlTeamIds: [4] });
        expect(ids((await getHomeFeed(me, NOW)).upcoming)).toEqual(["f1", "h2", "h3"]);
    });

    test("nothing chosen is an empty feed", async () => {
        await addGame(1, 1);
        await addMatch(1, 1);
        await prefer({ hiddenTournaments: ["PL", "CL", "NHL"] });
        const { live, upcoming, settled, prefs } = await getHomeFeed(me, NOW);
        expect([live, upcoming, settled]).toEqual([[], [], []]);
        expect(prefs.hidden).toEqual(["PL", "CL", "NHL"]);
    });

    test("live, open and finished matches go to their lists, the newest result first", async () => {
        await addMatch(1, -1, "PAUSED");
        await addMatch(2, -30, "FINISHED");
        await addMatch(3, -1); // started, not synced yet
        await addMatch(4, 5, "POSTPONED");
        await addGame(1, -2, "IN_PLAY");
        for (const i of [2, 3, 4]) await addGame(i, -20 - i, "FINISHED");
        const feed = await getHomeFeed(me, NOW);
        expect(ids(feed.live)).toEqual(["h1", "f1"]);
        expect(ids(feed.upcoming)).toEqual([]);
        expect(ids(feed.settled)).toEqual(["h2", "h3", "f2"]);
    });

    test("only the player's own picks are shown", async () => {
        await addMatch(1, 1);
        await addGame(1, 2);
        await db.userPrediction.createMany({ data: [{ userId: other, matchId: 1, homeScore: 5, awayScore: 5 }] });
        await db.nhlPrediction.createMany({ data: [{ userId: other, gameId: 1, homeScore: 5, awayScore: 5 }, { userId: me, gameId: 1, homeScore: 3, awayScore: 2 }] });
        const [match, game] = (await getHomeFeed(me, NOW)).upcoming;
        expect([match.id, match.pick]).toEqual([1, null]);
        expect([game.id, game.pick]).toEqual([1, { home: 3, away: 2 }]);
    });

    test("the last results stand by the teams of their sport, newest first, although the ids are the same", async () => {
        await addMatch(1, 1);
        await addGame(1, 2);
        await addMatch(2, -50, "FINISHED");
        await addMatch(3, -80, "FINISHED", [3, 1]);
        for (let i = 1; i <= 6; i++) await addGame(10 + i, -10 * i, "FINISHED", i % 2 ? [1, 3] : [3, 1]);
        const [match, game] = (await getHomeFeed(me, NOW)).upcoming;
        expect(match.home.form!.map((f) => [f.matchId, f.result])).toEqual([[2, "W"], [3, "L"]]);
        expect(match.away.form!.map((f) => [f.matchId, f.result])).toEqual([[2, "L"]]);
        expect(game.home.form!.map((f) => [f.matchId, f.result])).toEqual([[11, "W"], [12, "L"], [13, "W"], [14, "L"], [15, "W"]]); // five at most
        expect(game.away.form).toEqual([]);
    });

    test("the statistics count both sports, the streak by the time of the matches", async () => {
        const pick = { homeScore: 1, awayScore: 0 };
        await addMatch(1, -1, "FINISHED");
        await addMatch(2, -200, "FINISHED"); // the week before
        await addGame(1, -2, "FINISHED");
        await addGame(2, -3, "FINISHED");
        await addGame(3, 1);
        await db.userPrediction.createMany({
            data: [{ userId: me, matchId: 1, ...pick, pointsAwarded: 2 }, { userId: me, matchId: 2, ...pick, pointsAwarded: 1 }, { userId: other, matchId: 1, ...pick, pointsAwarded: 2 }],
        });
        await db.nhlPrediction.createMany({
            data: [{ userId: me, gameId: 1, ...pick, pointsAwarded: 3 }, { userId: me, gameId: 2, ...pick, pointsAwarded: 0 }, { userId: me, gameId: 3, ...pick }],
        });
        expect(await new DashboardService().getUserStats(me, NOW)).toEqual({ total: 6, weekly: 5, streak: 2, hitRate: 75, settledPicks: 4 });
    });
});
