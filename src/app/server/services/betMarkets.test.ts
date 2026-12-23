import { expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { matchOdds, PICK_WINS } from "./betMarkets";

const winners = (home: number, away: number) =>
    Object.entries(PICK_WINS).filter(([, wins]) => wins(home, away)).map(([pick]) => pick);
const odds = (h: string, d: string, a: string, over?: string, under?: string) => {
    const decimal = (o?: string) => (o ? new Prisma.Decimal(o) : null);
    return matchOdds({ oddsHome: decimal(h), oddsDraw: decimal(d), oddsAway: decimal(a), oddsOver25: decimal(over), oddsUnder25: decimal(under) });
};

test("each score has its winning picks", () => {
    expect(winners(2, 1)).toEqual(["HOME", "HOME_DRAW", "HOME_AWAY", "OVER_2_5"]);
    expect(winners(1, 1)).toEqual(["DRAW", "HOME_DRAW", "DRAW_AWAY", "UNDER_2_5"]);
    expect(winners(0, 2)).toEqual(["AWAY", "HOME_AWAY", "DRAW_AWAY", "UNDER_2_5"]);
});

test("double chance comes from the match odds", () => {
    expect(odds("2.20", "3.43", "3.25", "1.80", "2.00")).toEqual({
        HOME: "2.20", DRAW: "3.43", AWAY: "3.25",
        HOME_DRAW: "1.34", HOME_AWAY: "1.31", DRAW_AWAY: "1.67",
        OVER_2_5: "1.80", UNDER_2_5: "2.00",
    });
});

test("a pick without odds, or worth 1.00 or less, is left out", () => {
    expect(odds("1.05", "15.00", "34.00")).toEqual({ HOME: "1.05", DRAW: "15.00", AWAY: "34.00", HOME_AWAY: "1.02", DRAW_AWAY: "10.41" });
});
