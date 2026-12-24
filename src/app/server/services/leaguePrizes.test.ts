import { describe, expect, test } from "bun:test";
import { placeRange, winners, type Prize } from "./leaguePrizes";

/** Players "p1", "p2", … with these points, best first. */
const table = (...points: number[]) => points.map((p, i) => ({ name: `p${i + 1}`, points: p }));
const won = (points: number[], prizes: Prize[]) =>
    winners(table(...points), prizes).map((w) => [w.place, w.player.name, w.text, w.fromBottom]);

const PRIZES: Prize[] = [
    { fromBottom: 1, text: "candy" },
    { from: 2, to: 3, text: "stickers" },
    { from: 1, to: 1, text: "jersey" },
];

describe("winners", () => {
    test("nobody takes part", () => {
        expect(won([], PRIZES)).toEqual([]);
    });

    test("one player takes the first prize and no candy on top of it", () => {
        expect(won([5], PRIZES)).toEqual([[1, "p1", "jersey", false]]);
    });

    test("two players: both places are prizes from the top", () => {
        expect(won([5, 3], PRIZES)).toEqual([[1, "p1", "jersey", false], [2, "p2", "stickers", false]]);
    });

    test("a hundred players: a range of places, then the last one, who has no points", () => {
        const points = Array.from({ length: 100 }, (_, i) => 99 - i);
        expect(won(points, PRIZES)).toEqual([
            [1, "p1", "jersey", false],
            [2, "p2", "stickers", false],
            [3, "p3", "stickers", false],
            [100, "p100", "candy", true],
        ]);
    });

    test("a place from the top needs points", () => {
        expect(won([4, 0, 0, 0], PRIZES)).toEqual([[1, "p1", "jersey", false], [4, "p4", "candy", true]]);
    });

    test("no candy on a place that has a prize from the top, also when nobody got that prize", () => {
        expect(won([4, 0, 0], PRIZES)).toEqual([[1, "p1", "jersey", false]]);
    });

    test("the place from the bottom is counted from the end", () => {
        expect(won([9, 7, 5, 3], [{ fromBottom: 2, text: "candy" }])).toEqual([[3, "p3", "candy", true]]);
    });

    test("fewer players than the place from the bottom", () => {
        expect(won([9, 7], [{ fromBottom: 3, text: "candy" }])).toEqual([]);
    });
});

describe("placeRange", () => {
    const row = (points: number, exact = 0, goalDiff = 0, outcome = 0) => ({ points, exact, goalDiff, outcome });
    const rows = [row(9), row(9), row(7, 1), row(7, 0, 1), row(7, 0, 0, 1), row(3, 0, 1, 1), row(3, 0, 1, 1), row(3, 0, 1, 1)];
    const ranges = rows.map((_, i) => placeRange(rows, i));

    test("equal in everything that decides the order, also at both ends of the table", () => {
        expect(ranges).toEqual(["1–2", "1–2", "3", "4", "5", "6–8", "6–8", "6–8"]);
    });
});
