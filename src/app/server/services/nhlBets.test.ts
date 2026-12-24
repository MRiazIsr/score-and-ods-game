import { expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { toSlip } from "./nhlBets";

const d = (o: string) => new Prisma.Decimal(o);
const team = (shortName: string) => ({ shortName, logoUrl: `${shortName}.svg` });
const leg = (pick: string, line: string | null, over: object = {}) => ({
    gameId: 1, pick, odds: d("1.82"), line: line && d(line),
    game: {
        startsAt: new Date("2026-12-27T00:00:00Z"), status: "FINISHED", homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3,
        homeTeam: team("Bruins"), awayTeam: team("Islanders"), ...over,
    },
});
const slip = (...legs: object[]) => toSlip({ id: "s", stake: 100, payout: null, round: { week: 13 }, legs } as never, (week) => `Week ${week}`);

test("a leg shows the regulation score, and the final one after overtime", () => {
    expect(slip(leg("OVER", "6.5")).legs[0]).toEqual({
        matchId: 1, home: "Bruins", away: "Islanders", utcDate: "2026-12-27T00:00:00.000Z", pick: "OVER", line: "6.5", odds: "1.82", void: false, score: "3:3 (4:3)",
    });
    expect(slip(leg("HOME", null, { homeScore: 5, awayScore: 1, homeScoreReg: 5, awayScoreReg: 1 })).legs[0]).toMatchObject({ score: "5:1", line: undefined });
    expect(slip(leg("HOME", null, { status: "TIMED" })).legs[0].score).toBeNull();
});

test("void picks do not count in the odds of the slip", () => {
    const { odds, legs, roundLabel } = slip(leg("OVER", "7"), leg("DRAW", null), leg("HOME", null, { status: "CANCELED" }));
    expect([odds, legs.map((l) => l.void), roundLabel]).toEqual([["1.82"], [true, false, true], "Week 13"]);
});
