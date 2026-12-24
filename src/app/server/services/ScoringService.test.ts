import { expect, test } from "bun:test";
import { RULES_VERSION, scoredColumns, scorePrediction } from "./ScoringService";

const cases: Array<[predicted: string, actual: string, points: number, rule: string]> = [
    ["2:1", "2:1", 3, "exact"],
    ["0:0", "0:0", 3, "exact"],
    ["2:0", "3:1", 2, "goalDiff"],
    ["0:1", "1:2", 2, "goalDiff"],
    ["0:0", "2:2", 2, "goalDiff"],
    ["1:0", "3:0", 1, "outcome"],
    ["0:3", "0:1", 1, "outcome"],
    ["1:0", "0:1", 0, "miss"],
    ["2:1", "2:2", 0, "miss"],
    ["1:1", "1:0", 0, "miss"],
];

const parse = (s: string) => {
    const [home, away] = s.split(":").map(Number);
    return { home, away };
};

for (const [predicted, actual, points, rule] of cases) {
    test(`pick ${predicted}, result ${actual} → ${points} (${rule})`, () => {
        expect(scorePrediction(parse(predicted), parse(actual))).toEqual({ points, rule } as never);
    });
}

test("scores a new prediction, leaves a scored one, and scores again after a correction", () => {
    const p = { homeScore: 2, awayScore: 2, pointsAwarded: null, scoredActualHome: null, scoredActualAway: null, rulesVersion: null };
    const now = new Date("2026-12-27T06:00:00Z");
    const first = scoredColumns(p, { home: 3, away: 3 }, now)!;
    expect(first).toEqual({ pointsAwarded: 2, pointsRule: "goalDiff", scoredActualHome: 3, scoredActualAway: 3, rulesVersion: RULES_VERSION, scoredAt: now });
    expect(scoredColumns({ ...p, ...first }, { home: 3, away: 3 }, now)).toBeNull();
    expect(scoredColumns({ ...p, ...first }, { home: 2, away: 2 }, now)?.pointsAwarded).toBe(3);
    expect(scoredColumns({ ...p, ...first }, { home: 3, away: 3 }, now, RULES_VERSION + 1)).not.toBeNull();
});
