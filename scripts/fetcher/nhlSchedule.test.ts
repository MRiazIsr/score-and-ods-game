import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { parseSchedule, regulationScore } from "./nhlSchedule";

let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
    warn = spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

const team = (id: number, place: string, name: string, abbrev: string, score?: number) => ({
    id, commonName: { default: name }, placeName: { default: place }, abbrev, logo: `https://assets.nhle.com/${abbrev}_light.svg`, score,
});
const game = (over: Record<string, unknown> = {}, home?: number, away?: number) => ({
    id: 2026020602, season: 20262027, gameType: 2, startTimeUTC: "2026-12-27T00:00:00Z", gameState: "FUT", gameScheduleState: "OK",
    homeTeam: team(6, "Boston", "Bruins", "BOS", home), awayTeam: team(2, "New York", "Islanders", "NYI", away), ...over,
});
const finished = (last: string, home: number, away: number, over = {}) => game({ gameState: "OFF", gameOutcome: { lastPeriodType: last }, ...over }, home, away);
const page = (games: unknown[], date = "2026-12-26", numberOfGames: number | undefined = games.length) =>
    parseSchedule({
        gameWeek: [{ date, numberOfGames, games }], nextStartDate: "2027-01-02",
        regularSeasonStartDate: "2026-09-29", regularSeasonEndDate: "2027-04-10", playoffEndDate: "2027-06-10",
    });

test("regulation score", () => {
    expect(regulationScore(5, 2, "REG")).toEqual({ home: 5, away: 2 });
    expect(regulationScore(4, 3, "OT")).toEqual({ home: 3, away: 3 });
    expect(regulationScore(1, 2, "SO")).toEqual({ home: 1, away: 1 });
});

test("a finished overtime game keeps both scores", () => {
    const { games, seasonStart, playoffEnd, next } = page([finished("OT", 4, 3)]);
    expect(games).toEqual([{
        id: 2026020602, season: 20262027, gameType: 2, week: 13, gameDate: "2026-12-26", startsAt: new Date("2026-12-27T00:00:00Z"), status: "FINISHED",
        homeTeamId: 6, awayTeamId: 2, homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3, lastPeriod: "OT",
    }]);
    expect({ seasonStart, playoffEnd, next }).toEqual({ seasonStart: "2026-09-29", playoffEnd: "2027-06-10", next: "2027-01-02" });
});

test("a Sunday night game stays in the week of its NHL date", () => {
    const [g] = page([game({ startTimeUTC: "2026-12-28T01:00:00Z" })], "2026-12-27").games;
    expect([g.week, g.gameDate]).toEqual([13, "2026-12-27"]);
});

test("a team name is place + common name", () => {
    expect(page([game()]).teams).toContainEqual({
        id: 2, name: "New York Islanders", shortName: "Islanders", abbrev: "NYI", logoUrl: "https://assets.nhle.com/NYI_light.svg",
    });
});

test.each([
    ["PPD", "FUT", "POSTPONED"], ["SUSP", "LIVE", "SUSPENDED"], ["CNCL", "FUT", "CANCELED"], ["TBD", "FUT", "SCHEDULED"],
    ["OK", "FUT", "TIMED"], ["OK", "PRE", "TIMED"], ["OK", "LIVE", "IN_PLAY"], ["OK", "CRIT", "IN_PLAY"], ["OK", "OVER", "IN_PLAY"],
    ["OK", "FINAL", "FINISHED"], ["OK", "OFF", "FINISHED"],
])("schedule %s, game %s is %s", (gameScheduleState, gameState, status) => {
    const [g] = page([finished("REG", 2, 1, { gameScheduleState, gameState })]).games;
    expect(String(g.status)).toBe(status);
    expect(g.homeScore).toBe(status === "FINISHED" ? 2 : null);
    expect(warn).not.toHaveBeenCalled();
});

test("an unknown state is scheduled and logged", () => {
    const { games } = page([game({ gameState: "NEW" }), game({ id: 7, gameScheduleState: "ODD" })]);
    expect(games.map((g) => String(g.status))).toEqual(["SCHEDULED", "SCHEDULED"]);
    expect(warn).toHaveBeenCalledTimes(2);
});

test("preseason and all-star games are ignored", () => {
    const { games, teams } = page([game({ gameType: 1 }), game({ gameType: 4 })]);
    expect([games, teams]).toEqual([[], []]);
    expect(warn).not.toHaveBeenCalled();
});

test("a broken game is skipped, but counts as seen", () => {
    const result = page([game({ id: 1, gameState: "OFF" }), game({ id: 2, startTimeUTC: undefined }), game({ id: 3 })]);
    expect(result.games.map((g) => g.id)).toEqual([3]);
    expect([result.seenIds, result.complete]).toEqual([[1, 2, 3], true]);
    expect(warn).toHaveBeenCalledTimes(2);
});

test("a game without an id makes the page incomplete", () => {
    expect(page([game({ id: undefined }), game()]).complete).toBe(false);
    expect(page([null]).complete).toBe(false);
});

test("a page is complete only with as many games as it announces", () => {
    expect(page([game()]).complete).toBe(true);
    expect(page([game()], "2026-12-26", 2).complete).toBe(false);
    const { lastDate, seasonEnd } = page([]);
    expect([lastDate, seasonEnd]).toEqual(["2026-12-26", "2027-04-10"]);
});

test("a broken envelope throws", () => {
    for (const data of [{}, "<html>", null]) expect(() => parseSchedule(data)).toThrow();
});
