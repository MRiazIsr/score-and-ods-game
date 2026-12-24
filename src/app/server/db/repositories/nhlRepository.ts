import type { MatchStatus, NhlGame, NhlPrediction, NhlTeam } from "@prisma/client";
import type { NhlGameRow, NhlTeamRow, NhlWeek } from "@/app/server/modules/nhl/types";
import { mondayOf } from "@/app/server/services/nhlWeek";
import type { ScoreboardRow } from "@/app/server/services/scoreboardEntries";
import { RULES_VERSION, scoredColumns } from "@/app/server/services/ScoringService";
import { prisma } from "../client";
import { siteAccountWhere } from "./userRepository";

export type NhlGameWithPick = NhlGame & { homeTeam: NhlTeam; awayTeam: NhlTeam; predictions: NhlPrediction[] };

const OPEN_STATUSES: MatchStatus[] = ["SCHEDULED", "TIMED"];

/** The status can lag behind the start by an hour (fetcher interval), so the start time decides too. */
export function isNhlGameOpen(game: { status: MatchStatus; startsAt: Date }, now: Date = new Date()): boolean {
    return OPEN_STATUSES.includes(game.status) && game.startsAt > now;
}

export const nhlRepository = {
    async currentSeason(): Promise<number | null> {
        return (await prisma.nhlGame.aggregate({ _max: { season: true } }))._max.season;
    },

    /** Time of the oldest sync in the season. A cancelled game may be gone from the schedule for good, so it does not count. */
    async oldestSync(season: number): Promise<Date | null> {
        const { _min } = await prisma.nhlGame.aggregate({ _min: { syncedAt: true }, where: { season, status: { not: "CANCELED" } } });
        return _min.syncedAt;
    },

    async save(teams: NhlTeamRow[], games: NhlGameRow[], now: Date = new Date()): Promise<void> {
        await prisma.$transaction([
            ...teams.map(({ id, ...data }) => prisma.nhlTeam.upsert({ where: { id }, create: { id, ...data }, update: data })),
            ...games.map(({ id, gameDate, ...rest }) => {
                const data = { ...rest, gameDate: new Date(gameDate), syncedAt: now };
                return prisma.nhlGame.upsert({ where: { id }, create: { id, ...data }, update: data });
            }),
        ]);
    },

    /** Cancels games that have not started and are gone from the schedule, e.g. a playoff game 7 that was not needed. */
    async cancelMissing(season: number, seenIds: number[]): Promise<number> {
        const { count } = await prisma.nhlGame.updateMany({
            where: { season, status: { in: [...OPEN_STATUSES, "POSTPONED"] }, id: { notIn: seenIds } },
            data: { status: "CANCELED" },
        });
        return count;
    },

    /**
     * Awards points for finished games, and again when a score was corrected. Returns the number of predictions written.
     * Everyone who predicted the same score gets the same points, so a game is written per score, not per player.
     */
    async scoreFinished(season: number, now: Date = new Date()): Promise<number> {
        const groups = await prisma.$queryRaw<{ gameId: number; homeScore: number; awayScore: number; home: number; away: number }[]>`
            SELECT DISTINCT p.game_id AS "gameId", p.home_score AS "homeScore", p.away_score AS "awayScore",
                g.home_score_reg AS "home", g.away_score_reg AS "away"
            FROM nhl_predictions p
            JOIN nhl_games g ON g.id = p.game_id
            WHERE g.season = ${season} AND g.status = 'FINISHED'
                AND g.home_score_reg IS NOT NULL AND g.away_score_reg IS NOT NULL
                AND (p.points_awarded IS NULL
                    OR p.scored_actual_home IS DISTINCT FROM g.home_score_reg
                    OR p.scored_actual_away IS DISTINCT FROM g.away_score_reg
                    OR p.rules_version IS DISTINCT FROM ${RULES_VERSION})`;
        const unscored = { pointsAwarded: null, scoredActualHome: null, scoredActualAway: null, rulesVersion: null };
        const counts = await prisma.$transaction(groups.map(({ gameId, homeScore, awayScore, home, away }) =>
            prisma.nhlPrediction.updateMany({
                // by predicted score too: a pick changed since the read must not get these points
                where: { gameId, homeScore, awayScore },
                data: scoredColumns({ homeScore, awayScore, ...unscored }, { home, away }, now)!,
            })));
        return counts.reduce((sum, { count }) => sum + count, 0);
    },

    async weeks(season: number): Promise<NhlWeek[]> {
        const rows = await prisma.nhlGame.groupBy({ by: ["week"], where: { season }, _min: { gameDate: true }, orderBy: { week: "asc" } });
        return rows.map((r) => ({ week: r.week, start: mondayOf(r._min.gameDate!.toISOString().slice(0, 10)) }));
    },

    /** Games of a week with the prediction of this player only. */
    async findWeek(season: number, week: number, userId: string): Promise<NhlGameWithPick[]> {
        return prisma.nhlGame.findMany({
            where: { season, week },
            include: { homeTeam: true, awayTeam: true, predictions: { where: { userId } } },
            orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        });
    },

    async savePrediction(
        userId: string,
        gameId: number,
        homeScore: number,
        awayScore: number,
        now: Date = new Date(),
    ): Promise<"saved" | "closed" | "unknown"> {
        const game = await prisma.nhlGame.findUnique({ where: { id: gameId } });
        if (!game) return "unknown";
        if (!isNhlGameOpen(game, now)) return "closed";
        await prisma.nhlPrediction.upsert({
            where: { userId_gameId: { userId, gameId } },
            create: { userId, gameId, homeScore, awayScore },
            update: { homeScore, awayScore },
        });
        return "saved";
    },

    /** Predictions of finished games. Without `season` covers every season, without `userIds` every player. */
    async scoreboardRows({ season, week, userIds }: { season?: number; week?: number; userIds?: string[] }): Promise<ScoreboardRow[]> {
        const rows = await prisma.nhlPrediction.findMany({
            where: {
                game: { season, week, status: "FINISHED", homeScoreReg: { not: null }, awayScoreReg: { not: null } },
                userId: userIds && { in: userIds },
                user: { isBanned: false, isDeleted: false, ...siteAccountWhere },
            },
            include: { game: { select: { homeScoreReg: true, awayScoreReg: true } } },
        });
        return rows.map((r) => ({
            userId: r.userId,
            predicted: { home: r.homeScore, away: r.awayScore },
            actual: { home: r.game.homeScoreReg!, away: r.game.awayScoreReg! },
            pointsAwarded: r.pointsAwarded,
        }));
    },
};
