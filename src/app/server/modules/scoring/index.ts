import { Prisma } from "@prisma/client";
import { z } from "zod";
import { calculatePoints, type PointBreakdown, SCORING_RULES, scorePrediction, type ScoreTuple } from "./standard";

export type RulePoints = Record<Exclude<PointBreakdown, "miss">, number>;

/** What a prediction earns in a league. Rules see the prediction and the score only, so they are the same for every sport. */
export interface ScoringRules {
    /** What the players are told. */
    points: RulePoints;
    score(pick: ScoreTuple, actual: ScoreTuple): number;
    /** The same for a stored prediction "pr", in raw SQL. NULL while it has no points. */
    sql: Prisma.Sql;
}

/** Ours, for every league that did not choose others. The points are stored with the prediction. */
export const standardRules: ScoringRules = {
    points: { exact: SCORING_RULES.exact, goalDiff: SCORING_RULES.goalDiff, outcome: SCORING_RULES.outcome },
    score: calculatePoints,
    sql: Prisma.sql`pr.points_awarded`,
};

const Points = z.int().min(0).max(100);
/** What is stored for a league with own points. An exact score is also a right difference, and that a right outcome, so none of them may earn less. */
export const OwnRules = z.object({ module: z.literal("own"), exact: Points.min(1), goalDiff: Points, outcome: Points })
    .refine(({ exact, goalDiff, outcome }) => exact >= goalDiff && goalDiff >= outcome);

/** The owner sets the points. */
export const ownRules = ({ exact, goalDiff, outcome }: RulePoints): ScoringRules => ({
    points: { exact, goalDiff, outcome },
    score: (pick, actual) => ({ exact, goalDiff, outcome, miss: 0 })[scorePrediction(pick, actual).rule],
    sql: Prisma.sql`CASE pr.points_rule WHEN 'exact' THEN ${exact}::int WHEN 'goalDiff' THEN ${goalDiff}::int WHEN 'outcome' THEN ${outcome}::int WHEN 'miss' THEN 0 END`,
});

/** The adapter for `private_leagues.scoring`. Anything but valid rules means ours: a league must open either way. */
export function rulesOf(stored: unknown): ScoringRules {
    const own = OwnRules.safeParse(stored);
    return own.success ? ownRules(own.data) : standardRules;
}
