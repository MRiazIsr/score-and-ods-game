import { expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { MAX_PAYOUT, settleSlip } from "@/app/server/services/betSettlement";
import { possiblePayout, totalOdds } from "./betMath";

test("the payout shown before placing equals the payout the server settles", () => {
    const cases: [number, string[]][] = [
        [100, ["1.15"]],
        [100, ["1.85", "3.30"]],
        [777, ["1.01", "2.37", "11.50", "4.20"]],
        [1000, Array(10).fill("3.40")],
        [2_000_000, ["1.50"]],
    ];
    for (const [stake, odds] of cases) {
        const settled = settleSlip(
            stake,
            odds.map((o) => ({ pick: "HOME", odds: new Prisma.Decimal(o), status: "FINISHED", home: 1, away: 0 })),
        );
        expect(possiblePayout(stake, odds, MAX_PAYOUT)).toBe(settled!);
    }
});

test("combined odds are shown with two decimals", () => {
    expect(totalOdds(["1.85"])).toBe("1.85");
    expect(totalOdds(["1.85", "3.30"])).toBe("6.10");
    expect(totalOdds([])).toBe("1.00");
});
