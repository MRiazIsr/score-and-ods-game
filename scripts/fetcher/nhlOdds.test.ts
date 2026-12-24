import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type { NhlOddsDay } from "@/app/server/modules/nhl/types";
import { decimalOdds, parseNhlOdds, syncNhlOdds } from "./nhlOdds";

let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
    warn = spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

const odd = (description: string, value: number, qualifier = "") => ({ description, value, qualifier });
const game = (gameId: unknown, home: unknown[], away: unknown[]) => ({ gameId, homeTeam: { abbrev: "H", odds: home }, awayTeam: { abbrev: "A", odds: away } });
// Two games of the real answer of 2026-10-15, with its order of entries.
const TORONTO = game(
    2026020108,
    [odd("MONEY_LINE_3_WAY", 130), odd("MONEY_LINE_3_WAY", 320, "Draw"), odd("OVER_UNDER", -122, "O6.5"), odd("MONEY_LINE_2_WAY", -118), odd("PUCK_LINE", 200, "-1.5")],
    [odd("MONEY_LINE_3_WAY", 145), odd("MONEY_LINE_3_WAY", 320, "Draw"), odd("OVER_UNDER", 102, "U6.5"), odd("MONEY_LINE_2_WAY", -102), odd("PUCK_LINE", -245, "+1.5")],
);
const TAMPA = game(
    2026020111,
    [odd("PUCK_LINE", -108, "-1.5"), odd("MONEY_LINE_3_WAY", -160), odd("OVER_UNDER", 110, "O6.5"), odd("MONEY_LINE_2_WAY", -278), odd("MONEY_LINE_3_WAY", 360, "Draw")],
    [odd("MONEY_LINE_3_WAY", 360, "Draw"), odd("PUCK_LINE", -112, "+1.5"), odd("OVER_UNDER", -130, "U6.5"), odd("MONEY_LINE_2_WAY", 225), odd("MONEY_LINE_3_WAY", 300)],
);
const answer = (...games: unknown[]) => ({ currentOddsDate: "2026-10-15", lastUpdatedUTC: "2026-10-15T19:30:38Z", games });
const read = (...games: unknown[]) => parseNhlOdds(answer(...games)).odds;

test.each([[130, "2.30"], [320, "4.20"], [-122, "1.82"], [-160, "1.63"], [100, "2.00"], [-100, "2.00"]])("%i → %s", (american, decimal) => {
    expect(decimalOdds(american)).toBe(decimal);
});

test("American odds are never between -100 and 100", () => {
    expect([decimalOdds(0), decimalOdds(-99), decimalOdds(99)]).toEqual([null, null, null]);
});

test("reads the real answer", () => {
    const odds = read(TORONTO, TAMPA);
    expect(odds.get(2026020108)).toEqual({ home: "2.30", draw: "4.20", away: "2.45", total: { line: "6.5", over: "1.82", under: "2.02" } });
    expect(odds.get(2026020111)).toEqual({ home: "1.63", draw: "4.60", away: "4.00", total: { line: "6.5", over: "2.10", under: "1.77" } });
    expect(warn).not.toHaveBeenCalled();
});

test("a whole line is read too", () => {
    const [home, away] = [[...TORONTO.homeTeam.odds.slice(0, 2), odd("OVER_UNDER", -110, "O6")], [TORONTO.awayTeam.odds[0], odd("OVER_UNDER", -110, "U6.0")]];
    expect(read(game(1, home, away)).get(1)?.total).toEqual({ line: "6.0", over: "1.91", under: "1.91" });
});

test("a game without a 3-way price is absent, the others stay", () => {
    const noDraw = game(5, [odd("MONEY_LINE_3_WAY", 130)], [odd("MONEY_LINE_3_WAY", 145)]);
    expect([...read(noDraw, TAMPA).keys()]).toEqual([2026020111]);
});

test("the total is missing when one side of it is, or when the lines differ", () => {
    const [home, away] = [TORONTO.homeTeam.odds as ReturnType<typeof odd>[], TORONTO.awayTeam.odds as ReturnType<typeof odd>[]];
    const without = away.filter((o) => o.description !== "OVER_UNDER");
    expect(read(game(1, home, without)).get(1)).toEqual({ home: "2.30", draw: "4.20", away: "2.45", total: null });
    expect(read(game(1, home, [...without, odd("OVER_UNDER", 102, "U5.5")])).get(1)?.total).toBeNull();
    expect(read(game(1, home, [...without, odd("OVER_UNDER", 102, "U")])).get(1)?.total).toBeNull();
});

test("a broken game is skipped and logged", () => {
    expect([...read(game("x", [], []), { gameId: 3 }, TORONTO).keys()]).toEqual([2026020108]);
    expect(warn).toHaveBeenCalledTimes(2);
});

test("one unreadable entry does not cost the game its other prices", () => {
    const { homeTeam, awayTeam } = TORONTO;
    const strange = game(1, [{ description: "PUCK_LINE", value: null, qualifier: "-1.5" }, null, ...homeTeam.odds], awayTeam.odds);
    expect(read(strange).get(1)?.home).toBe("2.30");
    expect(warn).not.toHaveBeenCalled();
});

test("games that are not priced yet are no error", () => {
    const unpriced = { gameId: 1, homeTeam: { abbrev: "H" }, awayTeam: { abbrev: "A" } };
    expect(read(unpriced, { ...unpriced, gameId: 2 }).size).toBe(0);
});

test("the day and the time of the prices come along", () => {
    expect(parseNhlOdds(answer())).toMatchObject({ date: "2026-10-15", updatedAt: new Date("2026-10-15T19:30:38Z") });
    expect(parseNhlOdds({ currentOddsDate: "2026-12-23", games: [] }).updatedAt).toBeNull(); // as on a day without games
});

test("a broken envelope throws, a day without games does not", () => {
    for (const data of [{}, "<html>", null, { games: [] }]) expect(() => parseNhlOdds(data)).toThrow();
    expect(read().size).toBe(0);
});

test("the odds of an answer are saved, also of an empty one", async () => {
    const now = new Date("2026-10-15T20:00:00Z");
    const saveOdds = mock(async (day: NhlOddsDay, _now?: Date) => day.odds.size);
    await syncNhlOdds(async () => answer(TORONTO, TAMPA), { saveOdds }, now);
    await syncNhlOdds(async () => answer(), { saveOdds }, now);
    expect(saveOdds.mock.calls.map(([day, at]) => [[...day.odds.keys()], at])).toEqual([[[2026020108, 2026020111], now], [[], now]]);
});

test("a failed or broken answer keeps the odds that are stored", async () => {
    const saveOdds = mock(async () => 0);
    await expect(syncNhlOdds(async () => Promise.reject(new Error("503")), { saveOdds })).rejects.toThrow("503");
    await expect(syncNhlOdds(async () => "<html>", { saveOdds })).rejects.toThrow();
    expect(saveOdds).not.toHaveBeenCalled();
});

test("an answer where no game can be read keeps them too", async () => {
    const saveOdds = mock(async () => 0);
    await expect(syncNhlOdds(async () => answer({ gameId: 1 }, { gameId: 2 }), { saveOdds })).rejects.toThrow("format");
    expect(saveOdds).not.toHaveBeenCalled();
});
