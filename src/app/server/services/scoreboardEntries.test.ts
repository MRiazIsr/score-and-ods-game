import { expect, test } from "bun:test";
import { scoreboardEntries, sumEntries, type ScoreboardRow } from "./scoreboardEntries";

const user = (id: string) => ({ id, username: `name-${id}`, tag: null });
const row = (userId: string, predicted: [number, number], pointsAwarded: number | null): ScoreboardRow => ({
    userId, predicted: { home: predicted[0], away: predicted[1] }, actual: { home: 3, away: 1 }, pointsAwarded,
});
const EXACT: [number, number] = [3, 1];
const DIFF: [number, number] = [2, 0];
const OUTCOME: [number, number] = [1, 0];
const MISS: [number, number] = [0, 1];

test("counts points and hits, and lists players without predictions", () => {
    const entries = scoreboardEntries([row("a", EXACT, 3), row("a", DIFF, 2), row("a", OUTCOME, 1), row("a", MISS, 0)], [user("b"), user("a")]);
    expect(entries).toEqual([
        { userId: "a", userName: "name-a", tag: null, predictedCount: 1, predictedDifference: 1, predictedOutcome: 1, points: 6 },
        { userId: "b", userName: "name-b", tag: null, predictedCount: 0, predictedDifference: 0, predictedOutcome: 0, points: 0 },
    ]);
});

test("equal points are ordered by exact scores, then by goal differences", () => {
    const entries = scoreboardEntries(
        [
            row("ones", OUTCOME, 1), row("ones", OUTCOME, 1), row("ones", OUTCOME, 1), row("ones", OUTCOME, 1), row("ones", OUTCOME, 1),
            row("diffs", DIFF, 2), row("diffs", DIFF, 2), row("diffs", OUTCOME, 1),
            row("exact", EXACT, 3), row("exact", OUTCOME, 1), row("exact", OUTCOME, 1),
        ],
        [user("ones"), user("diffs"), user("exact")],
    );
    expect(entries.map((e) => [e.userId, e.points])).toEqual([["exact", 5], ["diffs", 5], ["ones", 5]]);
});

test("a prediction that is not scored yet is counted live, an unknown player is left out", () => {
    const entries = scoreboardEntries([row("a", EXACT, null), row("gone", EXACT, 3)], [user("a")]);
    expect(entries.map((e) => [e.userId, e.points])).toEqual([["a", 3]]);
});

test("tables are summed by player and ordered again", () => {
    const football = scoreboardEntries([row("a", EXACT, 3)], [user("a"), user("b")]);
    const hockey = scoreboardEntries([row("b", DIFF, 2), row("b", DIFF, 2), row("c", OUTCOME, 1)], [user("b"), user("c")]);
    expect(sumEntries([football, hockey]).map((e) => [e.userId, e.points, e.predictedCount, e.predictedDifference, e.predictedOutcome])).toEqual([
        ["b", 4, 0, 2, 0],
        ["a", 3, 1, 0, 0],
        ["c", 1, 0, 0, 1],
    ]);
    expect(football.map((e) => e.points)).toEqual([3, 0]); // the tables themselves stay as they were
    expect(sumEntries([])).toEqual([]);
});
