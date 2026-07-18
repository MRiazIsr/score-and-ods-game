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

/** Back-compat wrapper — points only. */
export function calculatePoints(predicted: ScoreTuple, actual: ScoreTuple): number {
    return scorePrediction(predicted, actual).points;
}

/** Back-compat wrapper — rule only. */
export function pointsBreakdown(
    predicted: ScoreTuple,
    actual: ScoreTuple,
): PointBreakdown {
    return scorePrediction(predicted, actual).rule;
}
