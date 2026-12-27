import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { PickInput } from "./betRepository";

// Needs a migrated, disposable database: every table it uses is wiped before each test.
//   TEST_DATABASE_URL=postgresql://.../odds_game_test bun test betRepository.db
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("betRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { betRepository: bets } = await import("./betRepository");

    const NOW = new Date("2026-12-24T12:00:00Z");
    const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
    let seasonId: string;
    let user: string;

    const addMatch = (id: number, over: Record<string, unknown> = {}) =>
        db.match.create({
            data: {
                id, competitionId: 1, seasonId, stage: "REGULAR_SEASON", matchday: 17, homeTeamId: 1, awayTeamId: 2,
                utcDate: hours(24), status: "TIMED", oddsHome: "1.85", oddsDraw: "3.30", oddsAway: "4.20",
                oddsOver25: "1.90", ...over,
            },
        });
    const roundId = async (matchday = 17) => (await db.betRound.findFirstOrThrow({ where: { matchday } })).id;
    const home = (matchId: number, odds = "1.85") => ({ matchId, pick: "HOME" as const, odds });
    const place = async (stake: number, picks: PickInput[], userId = user) =>
        bets.placeSlips(userId, await roundId(), [{ stake, picks }], NOW);
    const finish = (id: number, h: number, a: number) =>
        db.match.update({ where: { id }, data: { status: "FINISHED", homeScoreReg: h, awayScoreReg: a } });

    beforeEach(async () => {
        await db.betSlip.deleteMany();
        await db.betRound.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
        await db.user.deleteMany();
        await db.competition.create({ data: { id: 1, code: "PL", name: "PL", type: "LEAGUE", oddsSyncedAt: NOW } });
        const season = await db.season.create({ data: { competitionId: 1, year: 2026 } });
        seasonId = season.id;
        await db.competition.update({ where: { id: 1 }, data: { activeSeasonId: seasonId } });
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        user = (await db.user.create({ data: { username: "u1" } })).id;
    });
    afterAll(() => db.$disconnect());

    test("the round after the nearest one opens 3 days ahead, once and only with odds", async () => {
        await addMatch(1);
        await addMatch(2, { utcDate: hours(30) });
        await addMatch(3, { matchday: 18, utcDate: hours(73) });
        await addMatch(4, { matchday: 19, oddsDraw: null });
        expect(await bets.openRounds(NOW)).toBe(1);
        expect(await bets.openRounds(NOW)).toBe(0);
        expect(await bets.openRounds(hours(2))).toBe(1);
        expect((await bets.getBank(user, seasonId)).bank).toBe(7000);
    });

    test("the nearest round opens at once, however far away it is", async () => {
        await addMatch(1, { matchday: 17, utcDate: hours(700) });
        await addMatch(2, { matchday: 18, utcDate: hours(800) });
        expect(await bets.openRounds(NOW)).toBe(1);
        expect((await bets.findOpenRounds(seasonId, NOW)).map((r) => r.matchday)).toEqual([17]);
        // The last match of round 17 has kicked off.
        await db.match.update({ where: { id: 1 }, data: { status: "IN_PLAY" } });
        expect(await bets.openRounds(NOW)).toBe(1);
        expect((await bets.findOpenRounds(seasonId, NOW)).map((r) => r.matchday)).toEqual([18]);
    });

    test("a postponed match of an old round does not block the next round", async () => {
        await addMatch(1, { matchday: 10, utcDate: hours(10) });
        await addMatch(2, { matchday: 18, utcDate: hours(20) });
        expect(await bets.openRounds(NOW)).toBe(2);
    });

    test("knockout legs do not share a round with the league stage, and the final opens once", async () => {
        await addMatch(1, { stage: "LEAGUE_STAGE", matchday: 1 });
        await addMatch(2, { stage: "PLAYOFFS", matchday: 1 });
        await addMatch(3, { stage: "FINAL", matchday: null });
        expect(await bets.openRounds(NOW)).toBe(3);
        expect(await bets.openRounds(NOW)).toBe(0);
    });

    test("a slip takes the stake from the bank", async () => {
        await addMatch(1);
        await bets.openRounds(NOW);
        expect(await place(300, [home(1)])).toEqual({ ok: true });
        expect(await bets.getBank(user, seasonId)).toEqual({ bank: 5700, inPlay: 300, profit: 0 });
        expect(await place(5701, [home(1)])).toEqual({ ok: false, reason: "insufficient" });
    });

    test("several singles are placed together or not at all", async () => {
        await addMatch(1);
        await bets.openRounds(NOW);
        const round = await roundId();
        const over = (odds = "1.90") => ({ matchId: 1, pick: "OVER_2_5" as const, odds });
        const chance = { matchId: 1, pick: "HOME_DRAW" as const, odds: "1.19" };
        const singles = (...slips: [number, PickInput][]) =>
            bets.placeSlips(user, round, slips.map(([stake, pick]) => ({ stake, picks: [pick] })), NOW);

        expect(await singles([5600, home(1)], [401, over()])).toEqual({ ok: false, reason: "insufficient" });
        expect(await singles([100, home(1)], [100, over("1.95")])).toEqual({ ok: false, reason: "oddsChanged" });
        // This match has no price for under 2.5.
        expect(await singles([100, { matchId: 1, pick: "UNDER_2_5", odds: "1.90" }])).toEqual({ ok: false, reason: "oddsChanged" });
        expect(await db.betSlip.count()).toBe(0);

        expect(await singles([500, home(1)], [300, over()], [200, chance])).toEqual({ ok: true });
        await finish(1, 1, 1);
        expect(await bets.settleSlips()).toBe(3);
        expect(await bets.getBank(user, seasonId)).toEqual({ bank: 5238, inPlay: 0, profit: -762 });
    });

    test("parallel slips cannot spend the same coins", async () => {
        await addMatch(1);
        await bets.openRounds(NOW);
        const round = await roundId();
        const results = await Promise.all(Array.from({ length: 5 }, () => bets.placeSlips(user, round, [{ stake: 3600, picks: [home(1)] }], NOW)));
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect((await bets.getBank(user, seasonId)).bank).toBe(2400);
    });

    test("changed odds, started matches, stale odds and foreign rounds are rejected", async () => {
        await addMatch(1);
        await addMatch(2, { matchday: 18 });
        await bets.openRounds(NOW);
        const round = await roundId();
        const place = (picks: PickInput[], now = NOW) => bets.placeSlips(user, round, [{ stake: 10, picks }], now);
        expect(await place([home(1, "1.90")])).toEqual({ ok: false, reason: "oddsChanged" });
        expect(await place([home(1)], hours(24))).toEqual({ ok: false, reason: "closed" });
        expect(await place([home(1)], hours(13))).toEqual({ ok: false, reason: "closed" });
        expect(await place([home(1), home(2)])).toEqual({ ok: false, reason: "closed" });
        expect(await place([home(1), home(1)])).toEqual({ ok: false, reason: "invalid" });
        expect(await place([])).toEqual({ ok: false, reason: "invalid" });
        expect(await db.betSlip.count()).toBe(0);
    });

    test("an express settles, and settles again when a score is corrected", async () => {
        await addMatch(1);
        await addMatch(2);
        await bets.openRounds(NOW);
        await place(100, [home(1), { matchId: 2, pick: "DRAW", odds: "3.30" }]);

        await finish(1, 2, 0);
        expect(await bets.settleSlips()).toBe(0);
        await finish(2, 1, 1);
        expect(await bets.settleSlips()).toBe(1);
        expect(await bets.settleSlips()).toBe(0);
        expect(await bets.getBank(user, seasonId)).toEqual({ bank: 6510, inPlay: 0, profit: 510 });

        await finish(2, 1, 2);
        expect(await bets.settleSlips()).toBe(1);
        expect(await bets.getBank(user, seasonId)).toEqual({ bank: 5900, inPlay: 0, profit: -100 });
    });

    test("the leaderboard ranks by settled profit and hides players without slips and banned ones", async () => {
        await addMatch(1);
        await addMatch(2);
        await bets.openRounds(NOW);
        const [open, banned] = await Promise.all(
            [{ username: "open" }, { username: "banned", isBanned: true }, { username: "idle" }].map((data) => db.user.create({ data })),
        );
        await place(100, [{ matchId: 1, pick: "AWAY", odds: "4.20" }]);
        await place(900, [home(2)], open.id);
        await place(100, [home(1)], banned.id);
        await finish(1, 1, 0);
        await bets.settleSlips();
        const rows = await bets.getLeaderboard(seasonId);
        expect(rows.map((r) => [r.username, r.profit, r.bank, r.won, r.settled])).toEqual([
            ["open", 0, 5100, 0, 0],
            ["u1", -100, 5900, 0, 1],
        ]);
    });
});
