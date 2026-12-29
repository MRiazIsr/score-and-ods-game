import type { MatchStatus } from "@prisma/client";
import { isNhlGameOpen, type NhlGameWithPick } from "@/app/server/db/repositories/nhlRepository";
import { calculatePoints, type ScoreTuple } from "@/app/server/modules/scoring/standard";

export interface NhlTeamView {
    id: number;
    name: string;
    logo: string;
}

export interface NhlGameView {
    id: number;
    startsAt: string;
    status: MatchStatus;
    /** A pick can be made or changed. */
    open: boolean;
    home: NhlTeamView;
    away: NhlTeamView;
    /** Only of a finished game. */
    regulation: ScoreTuple | null;
    /** Only of a game that did not end in regulation. */
    final: (ScoreTuple & { by: "OT" | "SO" }) | null;
    pick: ScoreTuple | null;
    /** Only with a pick and a result. */
    points: number | null;
}

export function toNhlGameView(game: NhlGameWithPick, now: Date = new Date()): NhlGameView {
    const { homeScore, awayScore, homeScoreReg, awayScoreReg, lastPeriod, predictions } = game;
    const finished = game.status === "FINISHED";
    const regulation = finished && homeScoreReg !== null && awayScoreReg !== null ? { home: homeScoreReg, away: awayScoreReg } : null;
    const by = lastPeriod === "OT" || lastPeriod === "SO" ? lastPeriod : null;
    const pick = predictions[0] ? { home: predictions[0].homeScore, away: predictions[0].awayScore } : null;
    return {
        id: game.id,
        startsAt: game.startsAt.toISOString(),
        status: game.status,
        open: isNhlGameOpen(game, now),
        home: { id: game.homeTeamId, name: game.homeTeam.shortName, logo: game.homeTeam.logoUrl },
        away: { id: game.awayTeamId, name: game.awayTeam.shortName, logo: game.awayTeam.logoUrl },
        regulation,
        final: finished && by && homeScore !== null && awayScore !== null ? { home: homeScore, away: awayScore, by } : null,
        pick,
        points: pick && regulation ? calculatePoints(pick, regulation) : null,
    };
}
