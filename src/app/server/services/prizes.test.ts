import { describe, expect, test } from "bun:test";
import type { Period } from "../db/repositories/prizeRepository";
import { PrizeInput, readPrizes, removeChange, saveChange } from "./prizes";

// 2026-12-24 is a Thursday: the week is 21–27 December.
const TODAY = "2026-12-24";
const ctx = { today: TODAY, season: null as string | null };
const JERSEY = [{ from: 1, to: 1, text: "jersey" }];
const CAP = [{ from: 1, to: 1, text: "cap" }];

const input = (part: Partial<PrizeInput> = {}): PrizeInput => ({ kind: "WEEK", rows: CAP, bottom: null, ...part });
const period = (part: Partial<Period> = {}): Period =>
    ({ id: "p1", kind: "WEEK", from: "2026-12-21", to: null, tournament: null, season: null, prizes: JERSEY, ...part });

describe("readPrizes", () => {
    const read = (part: Partial<PrizeInput>) => readPrizes(input(part));
    const row = (from: number, to = from, text = "x") => ({ from, to, text });

    test("cleans the texts and puts the places in order", () => {
        expect(read({ rows: [row(2, 3, "  two \n stickers\u202E "), row(1, 1, "jersey")], bottom: { place: 1, text: "candy" } })).toEqual(
            [{ from: 1, to: 1, text: "jersey" }, { from: 2, to: 3, text: "two stickers" }, { fromBottom: 1, text: "candy" }]);
    });

    test("places 1 to 100, none twice", () => {
        for (const rows of [[row(0)], [row(101)], [row(1, 101)]]) expect(read({ rows })).toBe("place");
        expect(read({ rows: [], bottom: { place: 0, text: "x" } })).toBe("place");
        expect(read({ rows: [row(3, 2)] })).toBe("placeOrder");
        expect(read({ rows: [row(3), row(1, 3)] })).toEqual({ twice: 3 });
        expect(read({ rows: [row(2), row(1, 5)] })).toEqual({ twice: 2 });
        expect(read({ rows: [row(1, 100)] })).toEqual([{ from: 1, to: 100, text: "x" }]);
    });

    test("a text of 1 to 80 characters, at most 10 prizes, at least one", () => {
        expect(read({ rows: [row(1, 1, "  ")] })).toBe("text");
        expect(read({ rows: [row(1, 1, "x".repeat(81))] })).toBe("text");
        expect(read({ rows: Array.from({ length: 11 }, (_, i) => row(i + 1)) })).toBe("tooMany");
        expect(read({ rows: [], bottom: null })).toBe("empty");
        expect(read({ rows: [], bottom: { place: 2, text: "candy" } })).toEqual([{ fromBottom: 2, text: "candy" }]);
    });

    test("a prize keeps its picture, and has no field without one", () => {
        const prizes = read({ rows: [{ ...row(1), picture: "a.webp" }, row(2)], bottom: { place: 1, text: "candy", picture: "b.webp" } });
        expect(prizes).toStrictEqual([{ from: 1, to: 1, text: "x", picture: "a.webp" }, { from: 2, to: 2, text: "x" }, { fromBottom: 1, text: "candy", picture: "b.webp" }]);
    });

    test("the input is checked for its shape", () => {
        expect(PrizeInput.safeParse({ kind: "MONTH", rows: [], bottom: null }).success).toBe(false);
        expect(PrizeInput.safeParse({ kind: "DATES", from: "24.12.2026", rows: [], bottom: null }).success).toBe(false);
    });
});

describe("saving the prizes of a week", () => {
    test("a new week starts on this week's Monday and repeats, or ends on Sunday", () => {
        expect(saveChange([], input({ repeats: true }), CAP, ctx)).toEqual(
            { create: [{ kind: "WEEK", from: "2026-12-21", to: null, tournament: null, season: null, prizes: CAP }] });
        expect(saveChange([], input({ repeats: false }), CAP, ctx)).toMatchObject({ create: [{ from: "2026-12-21", to: "2026-12-27" }] });
    });

    test("a change within the week changes the running one", () => {
        expect(saveChange([period()], input({ repeats: false }), CAP, ctx)).toEqual(
            { update: [{ id: "p1", data: { to: "2026-12-27", prizes: CAP } }] });
    });

    test("weeks that have ended keep their prizes: they are split off before the change", () => {
        expect(saveChange([period({ from: "2026-12-07" })], input({ repeats: true }), CAP, ctx)).toEqual({
            create: [{ kind: "WEEK", from: "2026-12-07", to: "2026-12-20", tournament: null, season: null, prizes: JERSEY }],
            update: [{ id: "p1", data: { from: "2026-12-21", to: null, prizes: CAP } }],
        });
    });

    test("a single week that has ended stays, and a new one stands next to it", () => {
        const ended = period({ from: "2026-12-14", to: "2026-12-20" });
        expect(saveChange([ended], input(), CAP, ctx)).toMatchObject({ create: [{ from: "2026-12-21" }] });
    });

    test("switching it off does not take away the prizes of the weeks that have ended", () => {
        expect(removeChange([period({ from: "2026-12-14" })], { kind: "WEEK" }, ctx)).toEqual({
            create: [{ kind: "WEEK", from: "2026-12-14", to: "2026-12-20", tournament: null, season: null, prizes: JERSEY }],
            remove: ["p1"],
        });
        expect(removeChange([period()], { kind: "WEEK" }, ctx)).toEqual({ remove: ["p1"] });
        expect(removeChange([period({ to: "2026-12-20" })], { kind: "WEEK" }, ctx)).toEqual({});
    });
});

describe("own dates", () => {
    const dates = (from: string, to: string) => input({ kind: "DATES", from, to });

    test("begin today or later and last up to a year", () => {
        expect(saveChange([], dates(TODAY, TODAY), CAP, ctx)).toEqual(
            { create: [{ kind: "DATES", from: TODAY, to: TODAY, tournament: null, season: null, prizes: CAP }] });
        expect(saveChange([], dates(TODAY, "2027-12-24"), CAP, ctx)).toHaveProperty("create");
        for (const [from, to] of [["2026-12-23", "2026-12-30"], [TODAY, "2027-12-25"], ["2026-12-30", "2026-12-29"]]) {
            expect(saveChange([], dates(from, to), CAP, ctx)).toBe("dates");
        }
        expect(saveChange([], input({ kind: "DATES" }), CAP, ctx)).toBe("dates");
    });

    const begun = period({ kind: "DATES", from: "2026-12-20", to: "2027-01-10" });

    test("once begun, the dates stay and the prizes can change", () => {
        expect(saveChange([begun], dates("2026-12-30", "2027-02-01"), CAP, ctx)).toEqual({ update: [{ id: "p1", data: { prizes: CAP } }] });
    });

    test("before the first day the dates can still move", () => {
        const next = period({ kind: "DATES", from: "2027-01-01", to: "2027-01-10" });
        expect(saveChange([next], dates("2027-01-02", "2027-01-12"), CAP, ctx)).toEqual(
            { update: [{ id: "p1", data: { from: "2027-01-02", to: "2027-01-12", prizes: CAP } }] });
    });

    test("after the end they are fixed and stay until closed", () => {
        const ended = period({ kind: "DATES", from: "2026-12-01", to: "2026-12-23" });
        expect(saveChange([ended], dates(TODAY, "2027-01-01"), CAP, ctx)).toHaveProperty("create");
        expect(removeChange([ended], { kind: "DATES" }, ctx)).toEqual({});
    });
});

describe("a season", () => {
    const season = { today: TODAY, season: "20262027" };
    const nhl = input({ kind: "SEASON", tournament: "NHL" });
    const stored = period({ kind: "SEASON", tournament: "NHL", season: "20262027", from: "2026-10-10" });

    test("belongs to its tournament and the season that is running", () => {
        expect(saveChange([], nhl, CAP, season)).toEqual(
            { create: [{ kind: "SEASON", from: TODAY, to: null, tournament: "NHL", season: "20262027", prizes: CAP }] });
        expect(saveChange([stored], nhl, CAP, season)).toEqual({ update: [{ id: "p1", data: { prizes: CAP } }] });
        expect(saveChange([stored], input({ kind: "SEASON", tournament: "PL" }), CAP, season)).toHaveProperty("create");
    });

    test("prizes of an earlier season are left alone", () => {
        const old = { ...stored, season: "20252026" };
        expect(saveChange([old], nhl, CAP, season)).toHaveProperty("create");
        expect(removeChange([old], { kind: "SEASON", tournament: "NHL" }, season)).toEqual({});
        expect(removeChange([stored], { kind: "SEASON", tournament: "NHL" }, season)).toEqual({ remove: ["p1"] });
    });
});
