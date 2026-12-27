import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { currentIsoWeek } from "@/app/server/services/isoWeek";

/** How many of the latest picks the streak and the hit rate look at. */
const RECENT = 25;

export interface UserStats {
    total: number;
    weekly: number;
    streak: number;
    hitRate: number;
    /** Recent picks with a result (up to 25); 0 means there is nothing to show stats for yet. */
    settledPicks: number;
}

export class DashboardService {
    /** Of every sport. */
    async getUserStats(userId: string, now: Date = new Date()): Promise<UserStats> {
        const { start, end } = currentIsoWeek(now);
        const [total, nhlTotal, weekly, nhlWeekly, football, hockey] = await Promise.all([
            predictionRepository.getTotalPoints(userId),
            nhlRepository.points(userId),
            predictionRepository.getPointsInRange(userId, start, end),
            nhlRepository.points(userId, { startsAt: { gte: start, lt: end } }),
            predictionRepository.getRecentScoredForUser(userId, RECENT),
            nhlRepository.recentScored(userId, RECENT),
        ]);
        const recent = [...football.map((p) => ({ at: p.match.utcDate, points: p.pointsAwarded ?? 0 })), ...hockey]
            .sort((a, b) => b.at.getTime() - a.at.getTime())
            .slice(0, RECENT)
            .map((p) => p.points);

        const hits = recent.filter((points) => points > 0).length;
        const firstMiss = recent.findIndex((points) => points <= 0);
        return {
            total: total + nhlTotal,
            weekly: weekly + nhlWeekly,
            streak: firstMiss === -1 ? recent.length : firstMiss,
            hitRate: recent.length ? Math.round((100 * hits) / recent.length) : 0,
            settledPicks: recent.length,
        };
    }
}
