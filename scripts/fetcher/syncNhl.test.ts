import { expect, test } from "bun:test";
import type { NhlGameRow } from "@/app/server/modules/nhl/types";
import { syncNhl } from "./syncNhl";

const NOW = new Date("2026-12-26T12:00:00Z");
const SEASON = 20262027;
const team = (id: number) => ({ id, commonName: { default: `T${id}` }, placeName: { default: "City" }, abbrev: `T${id}`, logo: "x.svg" });
const game = (id: number) => ({
    id, season: SEASON, gameType: 2, startTimeUTC: "2026-12-27T00:00:00Z", gameState: "FUT", gameScheduleState: "OK", homeTeam: team(1), awayTeam: team(2),
});
const page = (date: string, next: string | null, games: unknown[], over = {}) => ({
    gameWeek: [{ date, numberOfGames: games.length, games }], nextStartDate: next,
    regularSeasonStartDate: "2026-09-29", regularSeasonEndDate: "2027-01-02", playoffEndDate: "2027-06-10", ...over,
});

/** `pages` answers by date, any other date is an empty week. */
function setup({ pages = {}, season = SEASON, syncedAt = NOW }: { pages?: Record<string, unknown>; season?: number | null; syncedAt?: Date } = {}) {
    const asked: string[] = [];
    const saved: number[][] = [];
    const cancelled: [number, number[]][] = [];
    const scored: number[] = [];
    const get = async (date: string) => {
        asked.push(date);
        const answer = date in pages ? pages[date] : page(date, null, []);
        if (answer instanceof Error) throw answer;
        return answer;
    };
    const store = {
        currentSeason: async () => (saved.flat().length > 0 ? SEASON : season),
        oldestSync: async () => syncedAt,
        save: async (_teams: unknown, games: NhlGameRow[]) => void saved.push(games.map((g) => g.id)),
        cancelMissing: async (s: number, ids: number[]) => (cancelled.push([s, ids]), 0),
        scoreFinished: async (s: number) => (scored.push(s), 0),
    };
    return { asked, saved, cancelled, scored, run: () => syncNhl(get, store, NOW) };
}
const wholeSeason = {
    "2026-12-26": page("2026-12-26", "2027-01-02", [game(3)]),
    "2026-09-29": page("2026-09-29", "2026-10-06", [game(1)]),
    "2026-10-06": page("2026-10-06", "2026-12-26", [game(2)]),
    "2027-01-02": page("2027-01-02", null, [game(4)]),
};
const AROUND = ["2026-12-19", "2026-12-26", "2027-01-02"];
const LONG_AGO = new Date("2026-12-24T12:00:00Z");
const WALK = ["2026-12-26", "2026-09-29", "2026-10-06", "2026-12-26", "2027-01-02"];

test("an hourly run loads three pages and cancels nothing", async () => {
    const s = setup({ pages: wholeSeason });
    await s.run();
    expect(s.asked).toEqual(AROUND);
    expect(s.saved.flat()).toEqual([3, 4]);
    expect(s.cancelled).toEqual([]);
    expect(s.scored).toEqual([SEASON]);
});

test("the first run loads the whole season", async () => {
    const s = setup({ pages: wholeSeason, season: null });
    await s.run();
    expect(s.asked).toEqual(WALK);
    expect(s.saved.flat()).toEqual([1, 2, 3, 4]);
    expect(s.cancelled).toEqual([[SEASON, [1, 2, 3, 4]]]);
    expect(s.scored).toEqual([SEASON]);
});

test("a season synced more than 24 hours ago is loaded again", async () => {
    const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
    const old = setup({ pages: wholeSeason, syncedAt: hoursAgo(25) });
    await old.run();
    expect(old.asked).toEqual([...AROUND, ...WALK]);
    expect(old.cancelled).toHaveLength(1);
    const fresh = setup({ pages: wholeSeason, syncedAt: hoursAgo(23) });
    await fresh.run();
    expect(fresh.asked).toHaveLength(3);
});

test("the walk stops before the next season", async () => {
    const june = { regularSeasonStartDate: "2025-10-07", playoffEndDate: "2026-06-15" };
    const s = setup({ season: null, pages: {
        "2026-12-26": page("2026-12-26", null, [], june),
        "2025-10-07": page("2025-10-07", "2026-06-10", [game(1)], june),
        "2026-06-10": page("2026-06-10", "2026-09-16", [game(2)], june),
    } });
    await s.run();
    expect(s.asked).toEqual(["2026-12-26", "2025-10-07", "2026-06-10"]);
});

test("a failed page of the first load saves and cancels nothing", async () => {
    const s = setup({ season: null, pages: { ...wholeSeason, "2026-10-06": new Error("503") } });
    await expect(s.run()).rejects.toThrow("503");
    expect([s.saved, s.cancelled]).toEqual([[], []]);
});

test("a failed page of the daily load does not hold back the games around today", async () => {
    const s = setup({ syncedAt: LONG_AGO, pages: { ...wholeSeason, "2026-10-06": new Error("503") } });
    await expect(s.run()).rejects.toThrow("503");
    expect([s.saved, s.scored, s.cancelled]).toEqual([[[3, 4]], [SEASON], []]);
});

test("a page with fewer games than it announces cancels nothing", async () => {
    const short = page("2026-10-06", "2026-12-26", [], { gameWeek: [{ date: "2026-10-06", numberOfGames: 1, games: [] }] });
    const s = setup({ season: null, pages: { ...wholeSeason, "2026-10-06": short } });
    await s.run();
    expect([s.saved.flat(), s.cancelled]).toEqual([[1, 3, 4], []]);
});

test("a schedule that ends before the regular season does cancels nothing", async () => {
    const s = setup({ season: null, pages: { ...wholeSeason, "2026-10-06": page("2026-10-06", null, [game(2)]) } });
    await s.run();
    expect([s.saved.flat(), s.cancelled]).toEqual([[1, 2], []]);
});

test("an incomplete page cancels nothing", async () => {
    const s = setup({ season: null, pages: { ...wholeSeason, "2026-10-06": page("2026-10-06", "2026-12-26", [{}]) } });
    await s.run();
    expect(s.saved.flat()).toEqual([1, 3, 4]);
    expect(s.cancelled).toEqual([]);
});

test("a season without games cancels nothing", async () => {
    const s = setup({ season: null });
    await s.run();
    expect([s.cancelled, s.scored]).toEqual([[], []]);
});

test("a next date that does not move on is refused", async () => {
    const s = setup({ season: null, pages: { ...wholeSeason, "2026-10-06": page("2026-10-06", "2026-10-06", [game(2)]) } });
    await expect(s.run()).rejects.toThrow("2026-10-06");
    expect(s.saved).toEqual([]);
});
