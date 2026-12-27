import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { NhlOdds } from "@/app/server/modules/nhl/types";
import type { NhlPickInput } from "./nhlBetRepository";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("nhlBetRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { nhlBetRepository: bets } = await import("./nhlBetRepository");

    const SEASON = 20262027;
    const NOW = new Date("2026-12-26T15:00:00Z");
    const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
    const ODDS: NhlOdds = { home: "2.30", draw: "4.20", away: "2.45", total: { line: "6.5", over: "1.82", under: "2.02" } };
    let user: string;

    const wipe = async () => {
        await db.nhlBetRound.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany();
    };
    const addUser = async (username: string, over = {}) => (await db.user.create({ data: { username, ...over } })).id;
    const addGame = (id: number, over: Record<string, unknown> = {}) =>
        db.nhlGame.create({
            data: {
                id, season: SEASON, week: 13, gameType: 2, gameDate: new Date("2026-12-26"), startsAt: hours(8), status: "TIMED", homeTeamId: 1, awayTeamId: 2, syncedAt: NOW, ...over,
            },
        });
    const saveOdds = (games: Record<number, NhlOdds>, now = NOW, over: { date?: string; updatedAt?: Date | null } = {}) =>
        bets.saveOdds({ date: "2026-12-26", updatedAt: null, odds: new Map(Object.entries(games).map(([id, o]) => [Number(id), o])), ...over }, now);
    /** Games with odds in an open week. */
    const open = async (...ids: number[]) => {
        for (const id of ids) await addGame(id);
        await saveOdds(Object.fromEntries(ids.map((id) => [id, ODDS])));
        await bets.openWeeks(NOW);
    };
    const roundId = async (week = 13) => (await db.nhlBetRound.findFirstOrThrow({ where: { week } })).id;
    const home = (gameId: number): NhlPickInput => ({ gameId, pick: "HOME", odds: "2.30", line: null });
    const draw = (gameId: number): NhlPickInput => ({ gameId, pick: "DRAW", odds: "4.20", line: null });
    const over = (gameId: number, line: string | null = "6.5"): NhlPickInput => ({ gameId, pick: "OVER", odds: "1.82", line });
    const place = async (stake: number, picks: NhlPickInput[], userId = user, now = NOW) => bets.placeSlips(userId, await roundId(), [{ stake, picks }], now);
    const finish = (id: number, homeScore: number, awayScore: number, overtime = false) => {
        const tied = Math.min(homeScore, awayScore);
        return db.nhlGame.update({
            where: { id },
            data: { status: "FINISHED", homeScore, awayScore, homeScoreReg: overtime ? tied : homeScore, awayScoreReg: overtime ? tied : awayScore, lastPeriod: overtime ? "OT" : "REG" },
        });
    };
    const payouts = async () => (await bets.findSlips(user, SEASON)).map((s) => s.payout);
    const rejected = (reason: string) => ({ ok: false, reason }) as never;

    beforeEach(async () => {
        await wipe();
        user = await addUser("u1");
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `Team ${id}`, shortName: `T${id}`, abbrev: "T", logoUrl: "t.svg" })) });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("odds are stored for games to come, and a game missing from the answer loses them", async () => {
        await addGame(1);
        await addGame(2);
        await addGame(3, { startsAt: hours(-1) });
        expect(await saveOdds({ 1: ODDS, 2: { ...ODDS, total: null }, 3: ODDS, 99: ODDS })).toBe(2);
        const get = (id: number) => db.nhlGame.findUniqueOrThrow({ where: { id } });
        expect(await get(1)).toMatchObject({ oddsAt: NOW });
        expect([String((await get(1)).oddsHome), String((await get(1)).totalLine), (await get(2)).totalLine, (await get(3)).oddsHome]).toEqual(["2.3", "6.5", null, null]);

        // Game 1 has started since: it keeps the last odds, for the record.
        expect(await saveOdds({}, hours(9))).toBe(0);
        expect(String((await get(1)).oddsHome)).toBe("2.3");
        expect(await saveOdds({ 1: ODDS }, hours(1))).toBe(1);
        expect([(await get(2)).oddsHome, (await get(2)).oddsAt]).toEqual([null, null]);
    });

    test("odds of another day are not for the game, even when its number is in the answer", async () => {
        await addGame(1, { week: 14, gameDate: new Date("2026-12-31"), startsAt: hours(120) }); // moved, but the answer still lists it for today
        expect(await saveOdds({ 1: ODDS })).toBe(0);
        expect(await bets.openWeeks(NOW)).toBe(0);
        expect(await saveOdds({ 1: ODDS }, NOW, { date: "2026-12-31" })).toBe(1);
        expect(await saveOdds({ 1: ODDS })).toBe(0); // and it loses what it had
        expect((await db.nhlGame.findUniqueOrThrow({ where: { id: 1 } })).oddsAt).toBeNull();
    });

    test("prices are as old as the answer says, so a frozen answer closes betting", async () => {
        await addGame(1);
        await saveOdds({ 1: ODDS }, NOW, { updatedAt: hours(-2) });
        await bets.openWeeks(NOW);
        expect(await place(10, [home(1)])).toEqual({ ok: true });
        await saveOdds({ 1: ODDS }, hours(2), { updatedAt: hours(-2) });
        expect(await place(10, [home(1)], user, hours(2))).toEqual(rejected("closed"));
        await saveOdds({ 1: ODDS }, NOW, { updatedAt: hours(5) }); // a clock that is ahead does not make them newer
        expect((await db.nhlGame.findUniqueOrThrow({ where: { id: 1 } })).oddsAt).toEqual(NOW);
    });

    test("a slip of the last season still settles after the new schedule is loaded", async () => {
        await open(1);
        await place(100, [home(1)]);
        await addGame(9, { season: 20272028, week: 1 });
        await finish(1, 3, 2);
        expect(await bets.settleSlips(NOW)).toBe(1);
        expect(await payouts()).toEqual([230]);
    });

    test("a week opens once, with its first odds, and grants its budget", async () => {
        await addGame(1);
        await addGame(2, { week: 14, startsAt: hours(100) });
        expect(await bets.openWeeks(NOW)).toBe(0);
        expect((await bets.getBank(user, SEASON)).bank).toBe(5000);
        await saveOdds({ 1: ODDS });
        expect([await bets.openWeeks(NOW), await bets.openWeeks(hours(1))]).toEqual([1, 0]);
        expect((await bets.getBank(user, SEASON)).bank).toBe(6000);
        const rounds = await bets.findOpenRounds(SEASON, NOW);
        expect(rounds.map((r) => [r.week, r.games.map((g) => g.id)])).toEqual([[13, [1]]]);
        expect(await bets.findOpenRounds(SEASON, hours(4))).toEqual([]); // the odds are old
    });

    test("a slip takes the stake from the bank and keeps the odds and the line", async () => {
        await open(1, 2);
        expect(await place(100, [home(1), over(2)])).toEqual({ ok: true });
        expect(await bets.getBank(user, SEASON)).toEqual({ bank: 5900, inPlay: 100, profit: 0 });
        const [slip] = await bets.findSlips(user, SEASON);
        expect(slip.legs.map((l) => [l.gameId, l.pick, l.odds.toFixed(2), l.line?.toFixed(1) ?? null])).toEqual([[1, "HOME", "2.30", null], [2, "OVER", "1.82", "6.5"]]);
        expect(await place(5901, [home(1)])).toEqual(rejected("insufficient"));
    });

    test("several singles are placed together or not at all", async () => {
        await open(1);
        const slips = [{ stake: 10, picks: [home(1)] }, { stake: 10, picks: [{ ...over(1), odds: "1.99" }] }];
        expect(await bets.placeSlips(user, await roundId(), slips, NOW)).toEqual(rejected("oddsChanged"));
        expect(await db.nhlBetSlip.count()).toBe(0);
    });

    test("parallel slips cannot spend the same coins", async () => {
        await open(1);
        const results = await Promise.all(Array.from({ length: 5 }, () => place(4000, [home(1)])));
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect((await bets.getBank(user, SEASON)).bank).toBe(2000);
    });

    test("changed odds, a changed line, started games, old odds and foreign weeks are rejected", async () => {
        await open(1, 2);
        await addGame(3, { week: 14 });
        await saveOdds({ 1: ODDS, 2: ODDS, 3: ODDS });
        expect(await place(10, [{ ...home(1), odds: "2.31" }])).toEqual(rejected("oddsChanged"));
        expect(await place(10, [over(1, "5.5")])).toEqual(rejected("oddsChanged"));
        expect(await place(10, [over(1, null)])).toEqual(rejected("oddsChanged"));
        expect(await place(10, [home(3)])).toEqual(rejected("closed"));
        expect(await place(10, [home(1)], user, hours(4))).toEqual(rejected("closed"));
        await db.nhlGame.update({ where: { id: 1 }, data: { status: "POSTPONED" } });
        expect(await place(10, [home(1)])).toEqual(rejected("closed"));
        await saveOdds({ 2: ODDS }, hours(7.5));
        expect(await place(10, [home(2)], user, hours(8))).toEqual(rejected("closed"));
        expect(await place(10, [home(2), over(2)])).toEqual(rejected("invalid"));
        expect(await place(0, [home(2)])).toEqual(rejected("invalid"));
        expect(await db.nhlBetSlip.count()).toBe(0);
    });

    test("overtime: the draw and the total with the overtime goal win together", async () => {
        await open(1);
        await place(100, [draw(1)]);
        await place(100, [over(1)]);
        await place(100, [home(1)]);
        expect(await bets.settleSlips(NOW)).toBe(0);
        await finish(1, 4, 3, true);
        expect(await bets.settleSlips(NOW)).toBe(3);
        expect((await payouts()).sort()).toEqual([0, 182, 420]);
        expect(await bets.settleSlips(NOW)).toBe(0);
    });

    test("a total on the line returns the stake, by the line of the bet", async () => {
        await addGame(1);
        await saveOdds({ 1: { ...ODDS, total: { line: "6.0", over: "1.82", under: "2.02" } } });
        await bets.openWeeks(NOW);
        await place(100, [over(1, "6.0")]);
        await saveOdds({ 1: ODDS }, hours(1)); // the line moves to 6.5 afterwards
        await finish(1, 4, 2);
        await bets.settleSlips(NOW);
        expect(await payouts()).toEqual([100]);
    });

    test("a slip settles again when a score is corrected or a cancelled game returns", async () => {
        await open(1);
        await place(100, [home(1)]);
        await finish(1, 3, 2);
        await bets.settleSlips(NOW);
        expect(await payouts()).toEqual([230]);
        await finish(1, 2, 3);
        await bets.settleSlips(NOW);
        expect(await payouts()).toEqual([0]);
        await db.nhlGame.update({ where: { id: 1 }, data: { status: "CANCELED" } });
        await bets.settleSlips(NOW);
        expect(await payouts()).toEqual([100]);
        await db.nhlGame.update({ where: { id: 1 }, data: { status: "TIMED" } });
        expect(await bets.settleSlips(NOW)).toBe(1);
        expect(await payouts()).toEqual([null]);
    });

    test("the table has the players with slips of this season, without banned ones", async () => {
        await open(1);
        const [lucky, banned] = [await addUser("lucky"), await addUser("banned", { isBanned: true })];
        await addUser("idle");
        await place(100, [draw(1)]);
        await place(100, [home(1)], lucky);
        await place(100, [home(1)], banned);
        await finish(1, 3, 2);
        await bets.settleSlips(NOW);
        expect((await bets.getLeaderboard(SEASON)).map((r) => [r.username, r.profit, r.bank])).toEqual([["lucky", 130, 6130], ["u1", -100, 5900]]);
        expect(await bets.getLeaderboard(20272028)).toEqual([]);
    });
});
