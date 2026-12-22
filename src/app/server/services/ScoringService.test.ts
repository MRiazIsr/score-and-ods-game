import { expect, test } from "bun:test";
import { scorePrediction } from "./ScoringService";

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
