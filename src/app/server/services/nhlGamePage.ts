import type { NhlTeam } from "@prisma/client";
import { nhlRepository, type NhlGameWithTeams } from "@/app/server/db/repositories/nhlRepository";
import type { MatchOnPage } from "@/app/server/modules/competitions/types";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import type { TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { crowdBuckets, type CrowdBucket } from "@/app/server/services/auth/CrowdService";
import { toNhlGameView, type NhlGameView } from "@/app/server/services/nhlGames";

const FORM_GAMES = 5;
const GAMES_BETWEEN = 3;

const team = (t: NhlTeam) => ({ id: t.id, name: t.name, shortName: t.shortName, tla: t.abbrev, crest: t.logoUrl });

function toMatch(game: NhlGameWithTeams, regularTime: { home: number | null; away: number | null }): MatchOnPage {
    return {
        id: game.id,
        utcDate: game.startsAt.toISOString(),
        status: game.status,
        isStarted: game.startsAt <= new Date(),
        matchday: 0,
        stage: "REGULAR_SEASON",
        competition: { id: 0, code: "NHL", name: TOURNAMENTS.NHL.name, emblem: TOURNAMENTS.NHL.emblem },
        homeTeam: team(game.homeTeam),
        awayTeam: team(game.awayTeam),
        score: {
            winner: null,
            duration: "REGULAR",
            fullTime: { home: game.homeScore, away: game.awayScore },
            halfTime: { home: null, away: null },
            regularTime,
            penalties: null,
        },
    };
}

/** Form goes by the final score: in the NHL standings an overtime win is a win. */
export function toForm(games: NhlGameWithTeams[], teamId: number): TeamFormResult[] {
    return games.flatMap((g) => {
        if (g.homeScore === null || g.awayScore === null) return [];
        const isHome = g.homeTeamId === teamId;
        const [scored, conceded] = isHome ? [g.homeScore, g.awayScore] : [g.awayScore, g.homeScore];
        return {
            matchId: g.id,
            utcDate: g.startsAt.toISOString(),
            opponent: isHome ? g.awayTeam.name : g.homeTeam.name,
            isHome,
            result: scored > conceded ? "W" : "L",
            scored,
            conceded,
            decidedBy: g.lastPeriod === "OT" || g.lastPeriod === "SO" ? g.lastPeriod : null,
        } as const;
    });
}

export interface NhlGamePage {
    match: MatchOnPage;
    /** Its first year. */
    season: number;
    homeForm: TeamFormResult[];
    awayForm: TeamFormResult[];
    crowd: CrowdBucket[];
    h2h: MatchOnPage[];
    final: NhlGameView["final"];
}

/** Everything on the page of a game, or null when there is no such game. */
export async function getNhlGamePage(id: number, userId: string): Promise<NhlGamePage | null> {
    const game = await nhlRepository.findGame(id, userId);
    if (!game) return null;
    const { homeTeamId, awayTeamId, season } = game;
    const [homeGames, awayGames, between, picks] = await Promise.all([
        nhlRepository.lastGames(homeTeamId, FORM_GAMES),
        nhlRepository.lastGames(awayTeamId, FORM_GAMES),
        nhlRepository.lastGames(homeTeamId, GAMES_BETWEEN, { opponentId: awayTeamId, season, exceptId: id }),
        nhlRepository.visiblePicks(id),
    ]);
    const { regulation, final, pick } = toNhlGameView(game);
    return {
        match: { ...toMatch(game, regulation ?? { home: null, away: null }), predictedScore: pick ? { ...pick, isPredicted: true } : undefined },
        season: Math.floor(season / 10_000),
        homeForm: toForm(homeGames, homeTeamId),
        awayForm: toForm(awayGames, awayTeamId),
        crowd: crowdBuckets(picks),
        // without a regulation score the page shows the final one
        h2h: between.map((g) => toMatch(g, { home: null, away: null })),
        final,
    };
}
