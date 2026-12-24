import { Prisma, type BetPick, type MatchStatus } from "@prisma/client";
import { PICK_WINS } from "@/app/server/services/betMarkets";

/** Keeps one lucky express from deciding the whole season. */
export const MAX_PAYOUT = 1_000_000;

export interface SettleLeg {
    pick: BetPick;
    odds: Prisma.Decimal;
    status: MatchStatus;
    /** Regulation-time score, the same one predictions are scored against. */
    home: number | null;
    away: number | null;
}

/** `void`: the match was cancelled or the total is exactly on the line. `open`: no result yet. */
export type Outcome = "won" | "lost" | "void" | "open";

/** Payout of a slip: 0 when lost, null while a result is still open. A void pick counts with odds 1.00. */
export function settle(stake: number, legs: { odds: Prisma.Decimal; outcome: Outcome }[]): number | null {
    if (legs.some((l) => l.outcome === "lost")) return 0;
    if (legs.some((l) => l.outcome === "open")) return null;
    const total = legs.reduce((sum, l) => (l.outcome === "won" ? sum.mul(l.odds) : sum), new Prisma.Decimal(stake));
    return Math.max(stake, Math.min(MAX_PAYOUT, total.floor().toNumber()));
}

function outcomeOf({ pick, status, home, away }: SettleLeg): Outcome {
    if (status === "CANCELED") return "void";
    if (status !== "FINISHED" || home === null || away === null) return "open";
    return PICK_WINS[pick](home, away) ? "won" : "lost";
}

/** A football slip. */
export function settleSlip(stake: number, legs: SettleLeg[]): number | null {
    return settle(stake, legs.map((leg) => ({ odds: leg.odds, outcome: outcomeOf(leg) })));
}
