import { expect, mock, test } from "bun:test";
import type { MatchWithTeams } from "@/app/server/db/repositories/matchRepository";

mock.module("@/app/server/db/client", () => ({ prisma: {} }));
const { toMatchShare } = await import("./matchShare");

const now = new Date("2026-12-22T12:00:00Z");
const match = {
    stage: "REGULAR_SEASON", matchday: 17, status: "TIMED", utcDate: new Date("2026-12-22T21:30:00Z"),
    homeScoreReg: null, awayScoreReg: null, homeScoreFt: null, awayScoreFt: null,
    homeTeam: { name: "Arsenal FC", shortName: "Arsenal", tla: "ARS", crestUrl: null },
    awayTeam: { name: "Liverpool FC", shortName: null, tla: null, crestUrl: null },
} as unknown as MatchWithTeams;

test("an upcoming match shows Moscow time, which can be the next day", () => {
    const share = toMatchShare(match, "Premier League", now);
    expect(share).toMatchObject({ competition: "Premier League · Тур 17", kickoff: "23 декабря, 00:30 МСК", score: null, open: true });
    expect(share.away).toEqual({ name: "Liverpool FC", tla: "LIV", crest: null });
});

test("a live score is not shown, a final one is", () => {
    const goals = { homeScoreFt: 2, awayScoreFt: 1 };
    expect(toMatchShare({ ...match, ...goals, status: "IN_PLAY" } as MatchWithTeams, "PL", now)).toMatchObject({ score: null, open: false });
    expect(toMatchShare({ ...match, ...goals, status: "FINISHED" } as MatchWithTeams, "PL", now).score).toEqual({ home: 2, away: 1 });
});

test("a knockout leg is not called a round", () => {
    expect(toMatchShare({ ...match, stage: "QUARTER_FINALS", matchday: 1 } as MatchWithTeams, "UCL", now).competition).toBe("UCL");
});
