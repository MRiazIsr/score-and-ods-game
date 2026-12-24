import { expect, test } from "bun:test";
import type { NhlGameWithPick } from "@/app/server/db/repositories/nhlRepository";
import { toNhlGameView } from "./nhlGames";

const NOW = new Date("2026-12-26T12:00:00Z");
const team = (shortName: string) => ({ id: 1, name: `City ${shortName}`, shortName, abbrev: "X", logoUrl: `${shortName}.svg` });
const game = (over: object, pick?: [number, number]) =>
    ({
        id: 1, startsAt: new Date("2026-12-27T00:00:00Z"), status: "TIMED", homeTeam: team("Bruins"), awayTeam: team("Islanders"),
        homeScore: null, awayScore: null, homeScoreReg: null, awayScoreReg: null, lastPeriod: null,
        predictions: pick ? [{ homeScore: pick[0], awayScore: pick[1] }] : [], ...over,
    }) as unknown as NhlGameWithPick;
const result = (lastPeriod: string, home: number, away: number, regHome: number, regAway: number) => ({
    status: "FINISHED", lastPeriod, homeScore: home, awayScore: away, homeScoreReg: regHome, awayScoreReg: regAway,
});

test("an upcoming game is open and has no result", () => {
    expect(toNhlGameView(game({}, [2, 1]), NOW)).toEqual({
        id: 1, startsAt: "2026-12-27T00:00:00.000Z", status: "TIMED", open: true,
        home: { name: "Bruins", logo: "Bruins.svg" }, away: { name: "Islanders", logo: "Islanders.svg" },
        regulation: null, final: null, pick: { home: 2, away: 1 }, points: null,
    });
});

test("an overtime or shootout game shows both scores and is scored by regulation", () => {
    expect(toNhlGameView(game(result("OT", 4, 3, 3, 3), [2, 2]), NOW)).toMatchObject({
        open: false, regulation: { home: 3, away: 3 }, final: { home: 4, away: 3, by: "OT" }, points: 2,
    });
    expect(toNhlGameView(game(result("SO", 1, 2, 1, 1)), NOW)).toMatchObject({ final: { home: 1, away: 2, by: "SO" }, pick: null, points: null });
});

test("a game won in regulation has no second score, and a missed pick has zero points", () => {
    expect(toNhlGameView(game(result("REG", 5, 2, 5, 2), [0, 1]), NOW)).toMatchObject({ regulation: { home: 5, away: 2 }, final: null, points: 0 });
});

test("a live game is closed and has no result yet", () => {
    expect(toNhlGameView(game({ status: "IN_PLAY" }, [2, 1]), NOW)).toMatchObject({ open: false, regulation: null, final: null, points: null });
});
