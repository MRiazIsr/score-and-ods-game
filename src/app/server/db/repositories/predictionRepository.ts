import type { UserPrediction } from "@prisma/client";
import { prisma } from "../client";
import { scorePrediction, RULES_VERSION } from "@/app/server/services/ScoringService";

export type PredictionWithMatch = UserPrediction & {
    match: { utcDate: Date; status: string };
};

export const predictionRepository = {
    async upsert(
        userId: string,
        matchId: number,
        homeScore: number,
        awayScore: number,
    ): Promise<UserPrediction> {
        return prisma.userPrediction.upsert({
            where: { userId_matchId: { userId, matchId } },
            create: {
                userId,
                matchId,
                homeScore,
                awayScore,
                pointsAwarded: null,
            },
            update: { homeScore, awayScore },
        });
    },

    async findByUserAndMatch(
        userId: string,
        matchId: number,
    ): Promise<UserPrediction | null> {
        return prisma.userPrediction.findUnique({
            where: { userId_matchId: { userId, matchId } },
        });
    },

    async findAllByUser(userId: string): Promise<UserPrediction[]> {
        return prisma.userPrediction.findMany({ where: { userId } });
    },

    async findByMatch(matchId: number): Promise<UserPrediction[]> {
        return prisma.userPrediction.findMany({ where: { matchId } });
    },

    async findByUserAndCompetition(
        userId: string,
        competitionId: number,
        seasonId: string,
    ): Promise<PredictionWithMatch[]> {
        return prisma.userPrediction.findMany({
            where: {
                userId,
                match: { competitionId, seasonId },
            },
            include: { match: { select: { utcDate: true, status: true } } },
        });
    },

    async findVisibleUsersPredictionsForMatch(matchId: number): Promise<UserPrediction[]> {
        return prisma.userPrediction.findMany({
            where: {
                matchId,
                user: { isDeleted: false, isBanned: false },
            },
        });
    },

    /**
     * Total points across all finished matches for a user.
     * Dashboard widget.
     */
    async getTotalPoints(userId: string): Promise<number> {
        const agg = await prisma.userPrediction.aggregate({
            _sum: { pointsAwarded: true },
            where: { userId },
        });
        return agg._sum.pointsAwarded ?? 0;
    },

    /**
     * Points earned on matches whose utc_date falls inside [start, end).
     * Dashboard widget (current ISO week).
     */
    async getPointsInRange(
        userId: string,
        start: Date,
        end: Date,
    ): Promise<number> {
        const agg = await prisma.userPrediction.aggregate({
            _sum: { pointsAwarded: true },
            where: {
                userId,
                match: { utcDate: { gte: start, lt: end } },
            },
        });
        return agg._sum.pointsAwarded ?? 0;
    },

    /**
     * Recent scored predictions for a user, newest first.
     * Used to compute streak and hit-rate on Dashboard.
     */
    async getRecentScoredForUser(
        userId: string,
        limit = 25,
    ): Promise<PredictionWithMatch[]> {
        return prisma.userPrediction.findMany({
            where: {
                userId,
                pointsAwarded: { not: null },
                match: { status: "FINISHED" },
            },
            include: { match: { select: { utcDate: true, status: true } } },
            orderBy: { match: { utcDate: "desc" } },
            take: limit,
        });
    },

    /**
     * Scoreboard rows: (userId, username, totals + breakdowns) for a competition.
     * Without `seasonId` covers every season, `kickoff` narrows by match date, `userIds` by player.
     * Computed on-the-fly for correctness; `points_awarded` is already cached.
     * Breakdowns (exact/goalDiff/outcome) computed via ScoringService.breakdown from
     * predicted+actual scores since we store only pointsAwarded.
     */
    async findScoreboardRows(
        competitionId: number,
        { seasonId, kickoff, userIds }: { seasonId?: string; kickoff?: { gte: Date; lt: Date }; userIds?: string[] },
    ): Promise<
        Array<{
            userId: string;
            predicted: { home: number; away: number };
            actual: { home: number; away: number };
            pointsAwarded: number | null;
        }>
    > {
        const rows = await prisma.userPrediction.findMany({
            where: {
                match: {
                    competitionId,
                    seasonId,
                    utcDate: kickoff,
                    status: "FINISHED",
                    homeScoreFt: { not: null },
                    awayScoreFt: { not: null },
                },
                userId: userIds && { in: userIds },
                user: { isDeleted: false, isBanned: false },
            },
            include: {
                match: {
                    select: {
                        homeScoreFt: true,
                        awayScoreFt: true,
                        homeScoreReg: true,
                        awayScoreReg: true,
                    },
                },
            },
        });
        return rows.map((r) => ({
            userId: r.userId,
            predicted: { home: r.homeScore, away: r.awayScore },
            actual: {
                home: r.match.homeScoreReg ?? r.match.homeScoreFt!,
                away: r.match.awayScoreReg ?? r.match.awayScoreFt!,
            },
            pointsAwarded: r.pointsAwarded,
        }));
    },

    /**
     * Batch pre-filter for the hourly fetcher: given every FINISHED match with the
     * regulation score it would be scored against, return the ids of the ones that
     * actually have at least one prediction needing a (re)score. One query for a
     * whole season instead of a no-op round-trip per match.
     *
     * The predicate MUST mirror reconcilePointsForFinishedMatch exactly: unscored,
     * or the regulation score it was scored against drifted, or the rules version
     * changed. The three audit columns are nullable and `<> value` is NULL (not
     * true) for a NULL column in SQL, so each is additionally matched as `IS NULL`
     * — otherwise never-audited rows, the ones that most need scoring, would be
     * silently filtered out.
     *
     * Matches with no predictions simply never appear in the result.
     */
    async findMatchIdsNeedingScoring(
        matches: Array<{ matchId: number; regHome: number; regAway: number }>,
        rulesVersion: number = RULES_VERSION,
    ): Promise<Set<number>> {
        if (matches.length === 0) return new Set();

        const rows = await prisma.userPrediction.findMany({
            where: {
                OR: matches.map((m) => ({
                    matchId: m.matchId,
                    OR: [
                        { pointsAwarded: null },
                        { scoredActualHome: null },
                        { scoredActualAway: null },
                        { rulesVersion: null },
                        { scoredActualHome: { not: m.regHome } },
                        { scoredActualAway: { not: m.regAway } },
                        { rulesVersion: { not: rulesVersion } },
                    ],
                })),
            },
            select: { matchId: true },
            distinct: ["matchId"],
        });
        return new Set(rows.map((r) => r.matchId));
    },

    /**
     * Reconcile points for a FINISHED match against its regulation-time score.
     * Content-based idempotency: (re)scores a prediction when it is unscored,
     * when the regulation score it was scored against has drifted, or when the
     * rules version changed. Writes the audit columns on every (re)score.
     *
     * Returns counts of freshly-scored and re-scored predictions.
     */
    async reconcilePointsForFinishedMatch(
        matchId: number,
        regHome: number,
        regAway: number,
        rulesVersion: number = RULES_VERSION,
    ): Promise<{ scored: number; rescored: number }> {
        const preds = await prisma.userPrediction.findMany({
            where: { matchId },
            select: {
                id: true,
                homeScore: true,
                awayScore: true,
                pointsAwarded: true,
                scoredActualHome: true,
                scoredActualAway: true,
                rulesVersion: true,
            },
        });

        const now = new Date();
        let scored = 0;
        let rescored = 0;
        const updates: ReturnType<typeof prisma.userPrediction.update>[] = [];

        for (const p of preds) {
            const isFresh = p.pointsAwarded === null;
            const drift =
                p.scoredActualHome !== regHome ||
                p.scoredActualAway !== regAway ||
                p.rulesVersion !== rulesVersion;
            if (!isFresh && !drift) continue;

            const { points, rule } = scorePrediction(
                { home: p.homeScore, away: p.awayScore },
                { home: regHome, away: regAway },
            );
            if (isFresh) scored++;
            else rescored++;

            updates.push(
                prisma.userPrediction.update({
                    where: { id: p.id },
                    data: {
                        pointsAwarded: points,
                        pointsRule: rule,
                        scoredActualHome: regHome,
                        scoredActualAway: regAway,
                        rulesVersion,
                        scoredAt: now,
                    },
                }),
            );
        }

        if (updates.length > 0) await prisma.$transaction(updates);
        return { scored, rescored };
    },
};
