import { expect, test } from "bun:test";
import { Prisma, type NhlBetPick } from "@prisma/client";
import { nhlGameOdds, nhlOutcome } from "./nhlBetMarkets";

const d = (o: string | null) => (o === null ? null : new Prisma.Decimal(o));
/** 4:3 in overtime, 3:3 in regulation. */
const overtime = { status: "FINISHED", homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3 } as const;
const picks = (line: string, game: Parameters<typeof nhlOutcome>[2]) => {
    const all: NhlBetPick[] = ["HOME", "DRAW", "AWAY", "HOME_DRAW", "HOME_AWAY", "DRAW_AWAY", "OVER", "UNDER"];
    return all.map((pick) => nhlOutcome(pick, pick === "OVER" || pick === "UNDER" ? d(line) : null, game));
};

test("the winner counts by regulation, the total with overtime", () => {
    expect(picks("6.5", overtime)).toEqual(["lost", "won", "lost", "won", "lost", "won", "won", "lost"]);
    expect(picks("7.5", overtime).slice(6)).toEqual(["lost", "won"]);
    const regulation = { status: "FINISHED", homeScore: 5, awayScore: 1, homeScoreReg: 5, awayScoreReg: 1 } as const;
    expect(picks("5.5", regulation)).toEqual(["won", "lost", "lost", "won", "won", "lost", "won", "lost"]);
});

test("a total on the line is void", () => {
    expect(picks("7", overtime).slice(6)).toEqual(["void", "void"]);
});

test("a cancelled game is void, any other one without a result is open", () => {
    const none = { homeScore: null, awayScore: null, homeScoreReg: null, awayScoreReg: null };
    expect(new Set(picks("6.5", { ...none, status: "CANCELED" }))).toEqual(new Set(["void"]));
    for (const status of ["TIMED", "IN_PLAY", "POSTPONED", "SUSPENDED", "FINISHED"] as const) {
        expect(new Set(picks("6.5", { ...none, status }))).toEqual(new Set(["open"]));
    }
});

test("double chance comes from the 3-way odds, a pick worth 1.00 or less is absent", () => {
    const odds = { oddsHome: d("2.30"), oddsDraw: d("4.20"), oddsAway: d("2.45"), totalLine: d("6.5"), oddsOver: d("1.82"), oddsUnder: d("2.02") };
    expect(nhlGameOdds(odds)).toEqual({ HOME: "2.30", DRAW: "4.20", AWAY: "2.45", HOME_DRAW: "1.49", HOME_AWAY: "1.19", DRAW_AWAY: "1.55", OVER: "1.82", UNDER: "2.02" });
    expect(nhlGameOdds({ ...odds, oddsHome: d("1.05"), totalLine: null, oddsOver: null, oddsUnder: null })).toEqual({ HOME: "1.05", DRAW: "4.20", AWAY: "2.45", DRAW_AWAY: "1.55" });
});
