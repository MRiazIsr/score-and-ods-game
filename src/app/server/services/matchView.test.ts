import { expect, test } from "bun:test";
import type { MatchWithPick } from "@/app/server/db/repositories/matchRepository";
import type { NhlGameWithPick } from "@/app/server/db/repositories/nhlRepository";
import { footballMatch, hockeyMatch } from "./matchView";

const NOW = new Date("2026-12-27T12:00:00Z");
const LATER = new Date("2026-12-27T15:00:00Z");
const none = { homeScoreReg: null, awayScoreReg: null, homeScoreFt: null, awayScoreFt: null, homeScorePen: null, awayScorePen: null };
const club = (id: number, shortName: string | null) => ({ id, name: `${id} FC`, shortName, tla: null, crestUrl: null });
const football = (over: object = {}, pick?: [number, number]) =>
    footballMatch({
        id: 7, competitionId: 2001, matchday: null, stage: "LAST_16", status: "TIMED", utcDate: LATER, duration: "REGULAR", ...none,
        homeTeam: club(1, "Arsenal"), awayTeam: club(2, null), predictions: pick ? [{ homeScore: pick[0], awayScore: pick[1] }] : [], ...over,
    } as unknown as MatchWithPick, NOW)!;
const finished = { status: "FINISHED", utcDate: new Date("2026-12-26T20:00:00Z") };

test("a match to come is open and names its tournament, round and teams", () => {
    expect(football({}, [2, 1])).toMatchObject({
        sport: "football", href: "/match/7", tournament: "CL", round: { matchday: 0, stage: "LAST_16" }, open: true,
        home: { name: "Arsenal" }, away: { name: "2 FC", tla: "", crest: "" }, score: null, after: [], pick: { home: 2, away: 1 }, points: null,
    });
});

test("a match that has started is closed, although its status is late", () => {
    expect(football({ utcDate: NOW }).open).toBe(false);
    expect(football({ status: "POSTPONED" }).open).toBe(false);
});

test("the score of a running match is shown and brings no points yet", () => {
    expect(football({ status: "IN_PLAY", utcDate: NOW, homeScoreFt: 1, awayScoreFt: 0 }, [1, 0])).toMatchObject({ score: { home: 1, away: 0 }, after: [], points: null });
});

test("a pick is scored by regulation time, extra time and penalties stand apart", () => {
    // 1:1, then 2:2 after extra time, then 4:3 on penalties: the full score of the source holds them all
    const long = { ...finished, homeScoreReg: 1, awayScoreReg: 1, homeScoreFt: 6, awayScoreFt: 5, homeScorePen: 4, awayScorePen: 3, duration: "PENALTY_SHOOTOUT" };
    expect(football(long, [1, 1])).toMatchObject({
        score: { home: 1, away: 1 }, after: [{ home: 2, away: 2, by: "ET" }, { home: 4, away: 3, by: "PEN" }], points: 3,
    });
    expect(football({ ...long, homeScoreFt: 5, awayScoreFt: 4 }).after).toEqual([{ home: 4, away: 3, by: "PEN" }]); // no goals in extra time
    expect(football({ ...finished, homeScoreFt: 3, awayScoreFt: 1 }, [2, 0])).toMatchObject({ score: { home: 3, away: 1 }, after: [], points: 2 });
});

test("a match of a competition that is not on the site has no card", () => {
    expect(footballMatch({ competitionId: 1 } as MatchWithPick, NOW)).toBeNull();
});

test("an NHL game fits the same card", () => {
    const team = (id: number, shortName: string) => ({ id, name: shortName, shortName, abbrev: shortName.slice(0, 3).toUpperCase(), logoUrl: `${shortName}.svg` });
    const game = {
        id: 5, startsAt: finished.utcDate, status: "FINISHED", homeTeamId: 1, awayTeamId: 2, homeTeam: team(1, "Bruins"), awayTeam: team(2, "Islanders"),
        homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3, lastPeriod: "OT", predictions: [{ homeScore: 2, awayScore: 2 }],
    } as unknown as NhlGameWithPick;
    expect(hockeyMatch(game, NOW)).toEqual({
        sport: "hockey", id: 5, href: "/nhl/game/5", tournament: "NHL", round: null, startsAt: "2026-12-26T20:00:00.000Z", status: "FINISHED", open: false,
        home: { id: 1, name: "Bruins", tla: "BRU", crest: "Bruins.svg" }, away: { id: 2, name: "Islanders", tla: "ISL", crest: "Islanders.svg" },
        score: { home: 3, away: 3 }, after: [{ home: 4, away: 3, by: "OT" }], pick: { home: 2, away: 2 }, points: 2,
    });
});
