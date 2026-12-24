import type { MatchStatus, NhlGame, NhlPrediction, NhlTeam } from "@prisma/client";
import type { FeedKind } from "@/app/server/modules/feed/types";
import type { NhlGameRow, NhlTeamRow, NhlWeek } from "@/app/server/modules/nhl/types";
import { mondayOf } from "@/app/server/services/nhlWeek";
import type { ScoreboardRow } from "@/app/server/services/scoreboardEntries";
import { scoredColumns } from "@/app/server/services/ScoringService";
import { prisma } from "../client";

export type NhlGameWithTeams = NhlGame & { homeTeam: NhlTeam; awayTeam: NhlTeam };
export type NhlGameWithPick = NhlGameWithTeams & { predictions: NhlPrediction[] };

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
     * shortcut: re-reads every scored prediction of the season each hour, filter in SQL once that gets slow.
     */
    async scoreFinished(season: number, now: Date = new Date()): Promise<number> {
        const predictions = await prisma.nhlPrediction.findMany({
            where: { game: { season, status: "FINISHED" } },
            include: { game: { select: { homeScoreReg: true, awayScoreReg: true } } },
        });
        const updates = predictions.flatMap((p) => {
            const { homeScoreReg: home, awayScoreReg: away } = p.game;
            const data = home !== null && away !== null && scoredColumns(p, { home, away }, now);
            return data ? [prisma.nhlPrediction.update({ where: { id: p.id }, data })] : [];
        });
        if (updates.length > 0) await prisma.$transaction(updates);
        return updates.length;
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

    /** Games for the home page, the nearest first, with the prediction of this player only. Without `teamIds` of every team. */
    async findForFeed(kind: FeedKind, userId: string, limit: number, teamIds?: number[], now: Date = new Date()): Promise<NhlGameWithPick[]> {
        return prisma.nhlGame.findMany({
            where: {
                OR: teamIds && [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }],
                status: kind === "settled" ? "FINISHED" : { in: kind === "live" ? ["IN_PLAY", "PAUSED"] : OPEN_STATUSES },
                startsAt: kind === "upcoming" ? { gt: now } : undefined,
            },
            include: { homeTeam: true, awayTeam: true, predictions: { where: { userId } } },
            orderBy: [{ startsAt: kind === "settled" ? "desc" : "asc" }, { id: "asc" }],
            take: limit,
        });
    },

    async findGame(id: number, userId: string): Promise<NhlGameWithPick | null> {
        return prisma.nhlGame.findUnique({
            where: { id },
            include: { homeTeam: true, awayTeam: true, predictions: { where: { userId } } },
        });
    },

    /** Finished games of a team, newest first; with `opponentId` and `season` only the ones against that team in that season. */
    async lastGames(teamId: number, limit: number, against?: { opponentId: number; season: number; exceptId: number }): Promise<NhlGameWithTeams[]> {
        const opponent = against?.opponentId;
        return prisma.nhlGame.findMany({
            where: {
                status: "FINISHED",
                season: against?.season,
                id: against && { not: against.exceptId },
                OR: [{ homeTeamId: teamId, awayTeamId: opponent }, { awayTeamId: teamId, homeTeamId: opponent }],
            },
            include: { homeTeam: true, awayTeam: true },
            orderBy: { startsAt: "desc" },
            take: limit,
        });
    },

    /** Predictions of all players that are not banned or deleted. */
    async visiblePicks(gameId: number): Promise<{ homeScore: number; awayScore: number }[]> {
        return prisma.nhlPrediction.findMany({
            where: { gameId, user: { isBanned: false, isDeleted: false } },
            select: { homeScore: true, awayScore: true },
        });
    },

    /** Points of a player, of all games or of those that start inside [gte, lt). */
    async points(userId: string, startsAt?: { gte: Date; lt: Date }): Promise<number> {
        const { _sum } = await prisma.nhlPrediction.aggregate({ _sum: { pointsAwarded: true }, where: { userId, game: { startsAt } } });
        return _sum.pointsAwarded ?? 0;
    },

    /** The latest scored predictions of a player, newest first. */
    async recentScored(userId: string, limit: number): Promise<{ at: Date; points: number }[]> {
        const rows = await prisma.nhlPrediction.findMany({
            where: { userId, pointsAwarded: { not: null }, game: { status: "FINISHED" } },
            select: { pointsAwarded: true, game: { select: { startsAt: true } } },
            orderBy: { game: { startsAt: "desc" } },
            take: limit,
        });
        return rows.map((r) => ({ at: r.game.startsAt, points: r.pointsAwarded ?? 0 }));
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
                user: { isBanned: false, isDeleted: false },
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
