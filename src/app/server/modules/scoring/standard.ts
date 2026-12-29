export interface ScoreTuple {
    home: number;
    away: number;
}

export const SCORING_RULES = {
    exact: 3,
    goalDiff: 2,
    outcome: 1,
    miss: 0,
} as const;

/**
 * Version of SCORING_RULES + calculation semantics. Bump manually whenever the
 * rules or scorePrediction logic change so awards can be re-reconciled.
 */
export const RULES_VERSION = 1;

export type PointBreakdown = "exact" | "goalDiff" | "outcome" | "miss";

export interface ScoringResult {
    points: number;
    rule: PointBreakdown;
}

/**
 * Pure function — given a predicted and actual score, return the points AND the
 * rule that produced them, always consistent (single source of truth).
 *
 * Rules (checked most-valuable first):
 *   - Exact score:        3 points (exact)
 *   - Correct goal diff:  2 points (goalDiff)
 *   - Correct winner:     1 point  (outcome)
 *   - Miss:               0 points (miss)
 */
export function scorePrediction(predicted: ScoreTuple, actual: ScoreTuple): ScoringResult {
    if (predicted.home === actual.home && predicted.away === actual.away) {
        return { points: SCORING_RULES.exact, rule: "exact" };
    }
    if (predicted.home - predicted.away === actual.home - actual.away) {
        return { points: SCORING_RULES.goalDiff, rule: "goalDiff" };
    }
    const pOutcome = Math.sign(predicted.home - predicted.away);
    const aOutcome = Math.sign(actual.home - actual.away);
    if (pOutcome === aOutcome) {
        return { points: SCORING_RULES.outcome, rule: "outcome" };
    }
    return { points: SCORING_RULES.miss, rule: "miss" };
}

/** A stored prediction with the audit columns of its last scoring. */
export interface ScoredPrediction {
    homeScore: number;
    awayScore: number;
    pointsAwarded: number | null;
    scoredActualHome: number | null;
    scoredActualAway: number | null;
    rulesVersion: number | null;
}

/** Columns to write for a finished match, or null when the stored points are up to date. */
export function scoredColumns(p: ScoredPrediction, actual: ScoreTuple, now: Date, rulesVersion: number = RULES_VERSION) {
    if (
        p.pointsAwarded !== null &&
        p.scoredActualHome === actual.home &&
        p.scoredActualAway === actual.away &&
        p.rulesVersion === rulesVersion
    ) {
        return null;
    }
    const { points, rule } = scorePrediction({ home: p.homeScore, away: p.awayScore }, actual);
    return {
        pointsAwarded: points,
        pointsRule: rule,
        scoredActualHome: actual.home,
        scoredActualAway: actual.away,
        rulesVersion,
        scoredAt: now,
    };
}

/** Back-compat wrapper — points only. */
export function calculatePoints(predicted: ScoreTuple, actual: ScoreTuple): number {
    return scorePrediction(predicted, actual).points;
}
