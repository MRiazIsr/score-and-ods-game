import type { ScoreBoardEntry } from "@/app/server/modules/competitions/types";
import { scorePrediction, type ScoreTuple } from "@/app/server/modules/scoring/standard";

/** A prediction of a finished match. */
export interface ScoreboardRow {
    userId: string;
    predicted: ScoreTuple;
    actual: ScoreTuple;
    pointsAwarded: number | null;
}

const bestFirst = (a: ScoreBoardEntry, b: ScoreBoardEntry) =>
    b.points - a.points ||
    b.predictedCount - a.predictedCount ||
    b.predictedDifference - a.predictedDifference ||
    b.predictedOutcome - a.predictedOutcome;

/** One table row per player, best first. Players without predictions are listed with zeros. */
export function scoreboardEntries(
    rows: ScoreboardRow[],
    users: { id: string; username: string; tag: string | null }[],
): ScoreBoardEntry[] {
    const entries = new Map<string, ScoreBoardEntry>(
        users.map((u) => [
            u.id,
            { userId: u.id, userName: u.username, tag: u.tag, predictedCount: 0, predictedDifference: 0, predictedOutcome: 0, points: 0 },
        ]),
    );
    for (const row of rows) {
        const entry = entries.get(row.userId);
        if (!entry) continue;
        const { points, rule } = scorePrediction(row.predicted, row.actual);
        if (rule === "exact") entry.predictedCount++;
        else if (rule === "goalDiff") entry.predictedDifference++;
        else if (rule === "outcome") entry.predictedOutcome++;
        // Prefer cached points; fall back to live calc if null.
        entry.points += row.pointsAwarded ?? points;
    }
    return [...entries.values()].sort(bestFirst);
}
