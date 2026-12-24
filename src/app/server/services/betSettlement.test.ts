import { expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { MAX_PAYOUT, settle, settleSlip, type SettleLeg } from "./betSettlement";

const leg = (odds: string, pick: SettleLeg["pick"], score: [number, number] | null, status: SettleLeg["status"] = "FINISHED"): SettleLeg => ({
    odds: new Prisma.Decimal(odds),
    pick,
    status,
    home: score?.[0] ?? null,
    away: score?.[1] ?? null,
});
const won = (odds: string) => leg(odds, "HOME", [2, 0]);
const lost = leg("2.00", "DRAW", [2, 0]);
const pending = leg("2.00", "HOME", null, "TIMED");
const cancelled = (odds: string) => leg(odds, "HOME", null, "CANCELED");

test("each outcome is recognised", () => {
    expect(settleSlip(100, [leg("2.00", "HOME", [1, 0])])).toBe(200);
    expect(settleSlip(100, [leg("2.00", "DRAW", [1, 1])])).toBe(200);
    expect(settleSlip(100, [leg("2.00", "AWAY", [0, 1])])).toBe(200);
});

test("a single pays stake x odds, without float errors", () => {
    expect(settleSlip(100, [won("1.85")])).toBe(185);
    expect(settleSlip(100, [won("1.15")])).toBe(115); // 114.99999999999999 as a float
});

test("an express multiplies the odds and rounds down", () => {
    expect(settleSlip(100, [won("1.85"), won("3.30")])).toBe(610); // 610.5
});

test("one lost pick loses the slip, even while another match is still to come", () => {
    expect(settleSlip(100, [won("1.85"), lost])).toBe(0);
    expect(settleSlip(100, [pending, lost])).toBe(0);
});

test("a slip waits for every match", () => {
    expect(settleSlip(100, [won("1.85"), pending])).toBeNull();
    expect(settleSlip(100, [leg("2.00", "HOME", null, "POSTPONED")])).toBeNull();
    expect(settleSlip(100, [leg("2.00", "HOME", [1, 0], "IN_PLAY")])).toBeNull();
    expect(settleSlip(100, [leg("2.00", "HOME", null, "FINISHED")])).toBeNull();
});

test("a cancelled match counts with odds 1.00", () => {
    expect(settleSlip(100, [won("1.85"), cancelled("3.00")])).toBe(185);
    expect(settleSlip(100, [cancelled("3.00"), cancelled("2.00")])).toBe(100);
});

test("the payout is capped but never below the stake", () => {
    expect(settleSlip(600_000, [won("2.00")])).toBe(MAX_PAYOUT);
    expect(settleSlip(1_500_000, [cancelled("2.00")])).toBe(1_500_000);
});

test("settle: void counts as 1.00, a lost pick decides at once, an open one waits", () => {
    const d = (o: string) => new Prisma.Decimal(o);
    expect(settle(100, [{ odds: d("2.30"), outcome: "won" }, { odds: d("1.82"), outcome: "void" }])).toBe(230);
    expect(settle(100, [{ odds: d("1.82"), outcome: "void" }])).toBe(100);
    expect(settle(100, [{ odds: d("2.30"), outcome: "open" }, { odds: d("1.82"), outcome: "lost" }])).toBe(0);
    expect(settle(100, [{ odds: d("2.30"), outcome: "won" }, { odds: d("1.82"), outcome: "open" }])).toBeNull();
    expect(settle(1_000_000, [{ odds: d("2.00"), outcome: "won" }])).toBe(MAX_PAYOUT);
});
