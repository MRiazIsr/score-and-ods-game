import { describe, expect, test } from "bun:test";
import type { MatchWithPick } from "../db/repositories/matchRepository";
import { fromWire, wireId } from "../modules/matches";
import { toLeagueGame } from "@/app/server/modules/leagues/view";
import { standardRules } from "@/app/server/modules/scoring";
import { footballMatch } from "./matchView";
import { soonOnly } from "./widgetPlay";

const NOW = new Date("2026-12-26T12:00:00Z");
const at = (...days: string[]) => days.map((startsAt) => ({ startsAt }));

test("the games of 7 days, or of the first day after a longer break", () => {
    expect(soonOnly(at("2026-12-27T12:00:00Z", "2027-01-02T11:00:00Z", "2027-01-02T12:00:00Z"), NOW)).toHaveLength(2);
    expect(soonOnly(at("2027-02-01T12:00:00Z", "2027-02-01T20:00:00Z", "2027-02-02T13:00:00Z"), NOW)).toHaveLength(2);
    expect(soonOnly([], NOW)).toEqual([]);
});

test("one number tells the matches of all sports apart, and leads back", () => {
    for (const match of [{ sport: "football", id: 537 }, { sport: "hockey", id: 537 }] as const) expect(fromWire(wireId(match))).toEqual(match);
});

describe("a football match", () => {
    const match = (data: Partial<MatchWithPick>) => ({
        id: 537, competitionId: 2021, utcDate: new Date("2026-12-26T15:00:00Z"), status: "TIMED",
        homeTeam: { name: "Arsenal FC", shortName: "Arsenal", crestUrl: "a.svg" }, awayTeam: { name: "Chelsea FC", shortName: null, crestUrl: null },
        homeScoreFt: null, awayScoreFt: null, homeScoreReg: null, awayScoreReg: null, homeScorePen: null, awayScorePen: null, predictions: [], ...data,
    }) as unknown as MatchWithPick;
    const toFootballGame = (m: MatchWithPick, now: Date) => toLeagueGame(footballMatch(m, now)!, { tournaments: ["PL"], rules: standardRules });

    test("is open until it starts", () => {
        expect(toFootballGame(match({}), NOW)).toEqual({
            id: -537, startsAt: "2026-12-26T15:00:00.000Z", status: "TIMED", open: true, home: { name: "Arsenal", logo: "a.svg" }, away: { name: "Chelsea FC", logo: "" },
            regulation: null, final: null, pick: null, points: null,
        });
        expect(toFootballGame(match({ utcDate: NOW }), NOW).open).toBe(false);
        expect(toFootballGame(match({ status: "POSTPONED" }), NOW).open).toBe(false);
    });

    test("counts the score after 90 minutes", () => {
        const predictions = [{ homeScore: 1, awayScore: 1 }] as MatchWithPick["predictions"];
        const over = toFootballGame(match({ status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1, homeScoreReg: 1, awayScoreReg: 1, predictions }), NOW);
        expect([over.regulation, over.points]).toEqual([{ home: 1, away: 1 }, 3]);
        expect(toFootballGame(match({ status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1 }), NOW).regulation).toEqual({ home: 2, away: 1 });
    });
});
