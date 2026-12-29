import type { MatchStatus } from "@prisma/client";
import type { MatchWithPick } from "@/app/server/db/repositories/matchRepository";
import type { NhlGameWithPick } from "@/app/server/db/repositories/nhlRepository";
import type { Match } from "@/app/server/modules/competitions/types";
import { TOURNAMENT_CODES, TOURNAMENTS, type Sport, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { toNhlGameView } from "@/app/server/services/nhlGames";
import { calculatePoints, type ScoreTuple } from "@/app/server/modules/scoring/standard";

export interface TeamView {
    id: number;
    /** The short one, e.g. "Man United". */
    name: string;
    /** Shown when there is no crest. */
    tla: string;
    crest: string;
    /** Last results, newest first. Absent where the card does not show them. */
    form?: TeamFormResult[];
}

/** A match of any sport, for its card. */
export interface MatchView {
    sport: Sport;
    /** Unique within the sport only. */
    id: number;
    /** Its page. */
    href: string;
    tournament: TournamentCode;
    /** Null for a sport without rounds. */
    round: Pick<Match, "matchday" | "stage"> | null;
    startsAt: string;
    status: MatchStatus;
    /** A pick can be made or changed. */
    open: boolean;
    home: TeamView;
    away: TeamView;
    /** Of regulation time: picks are scored by it. Football has it during the match too. */
    score: ScoreTuple | null;
    /** The scores after regulation time: extra time and penalties, or overtime and a shootout. */
    after: (ScoreTuple & { by: "ET" | "PEN" | "OT" | "SO" })[];
    pick: ScoreTuple | null;
    /** Only of a finished match with a pick. */
    points: number | null;
}

const pair = (home: number | null, away: number | null): ScoreTuple | null => (home === null || away === null ? null : { home, away });

/** Null for a competition that is not on the site. */
export function footballMatch(m: MatchWithPick, now: Date = new Date()): MatchView | null {
    const tournament = TOURNAMENT_CODES.find((code) => TOURNAMENTS[code].competitionId === m.competitionId);
    if (!tournament) return null;

    const finished = m.status === "FINISHED";
    const score = pair(m.homeScoreReg ?? m.homeScoreFt, m.awayScoreReg ?? m.awayScoreFt);
    const penalties = pair(m.homeScorePen, m.awayScorePen);
    const full = pair(m.homeScoreFt, m.awayScoreFt);
    // the full score has the penalties in it
    const extra = full && { home: full.home - (penalties?.home ?? 0), away: full.away - (penalties?.away ?? 0) };
    const after: MatchView["after"] = [];
    if (finished && score && extra && (m.duration ?? "REGULAR") !== "REGULAR" && (extra.home !== score.home || extra.away !== score.away)) after.push({ ...extra, by: "ET" });
    if (finished && penalties) after.push({ ...penalties, by: "PEN" });

    const [prediction] = m.predictions;
    const pick = prediction ? { home: prediction.homeScore, away: prediction.awayScore } : null;
    const team = (t: MatchWithPick["homeTeam"]): TeamView => ({ id: t.id, name: t.shortName || t.name, tla: t.tla ?? "", crest: t.crestUrl ?? "" });
    return {
        sport: "football",
        id: m.id,
        href: `/match/${m.id}`,
        tournament,
        round: { matchday: m.matchday ?? 0, stage: m.stage ?? "REGULAR_SEASON" },
        startsAt: m.utcDate.toISOString(),
        status: m.status,
        // the status can lag behind the start by an hour (fetcher interval), so the start time decides too
        open: (m.status === "SCHEDULED" || m.status === "TIMED") && m.utcDate > now,
        home: team(m.homeTeam),
        away: team(m.awayTeam),
        score,
        after,
        pick,
        points: finished && pick && score ? calculatePoints(pick, score) : null,
    };
}

export function hockeyMatch(game: NhlGameWithPick, now: Date = new Date()): MatchView {
    const { id, startsAt, status, open, home, away, regulation, final, pick, points } = toNhlGameView(game, now);
    return {
        sport: "hockey",
        id,
        href: `/nhl/game/${id}`,
        tournament: "NHL",
        round: null,
        startsAt,
        status,
        open,
        home: { id: home.id, name: home.name, tla: game.homeTeam.abbrev, crest: home.logo },
        away: { id: away.id, name: away.name, tla: game.awayTeam.abbrev, crest: away.logo },
        score: regulation,
        after: final ? [final] : [],
        pick,
        points,
    };
}
