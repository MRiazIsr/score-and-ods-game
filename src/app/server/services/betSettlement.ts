import { Prisma, type BetPick, type MatchStatus } from "@prisma/client";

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

/** Payout of a slip: 0 when lost, null while the result is still open. */
export function settleSlip(stake: number, legs: SettleLeg[]): number | null {
    let total = new Prisma.Decimal(stake);
    let open = false;

    for (const leg of legs) {
        if (leg.status === "CANCELED") continue; // counts with odds 1.00
        if (leg.status !== "FINISHED" || leg.home === null || leg.away === null) {
            open = true;
            continue;
        }
        const outcome = leg.home > leg.away ? "HOME" : leg.home < leg.away ? "AWAY" : "DRAW";
        if (outcome !== leg.pick) return 0;
        total = total.mul(leg.odds);
    }

    if (open) return null;
    return Math.max(stake, Math.min(MAX_PAYOUT, total.floor().toNumber()));
}
