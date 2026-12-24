import type { BetPick, Match, Prisma } from "@prisma/client";

/** Odds as text with two decimals. A pick that cannot be bet on is absent. */
export type MatchOddsText = Partial<Record<BetPick, string>>;

/** Whether a pick wins, by the regulation-time score. */
export const PICK_WINS: Record<BetPick, (home: number, away: number) => boolean> = {
    HOME: (home, away) => home > away,
    DRAW: (home, away) => home === away,
    AWAY: (home, away) => home < away,
    HOME_DRAW: (home, away) => home >= away,
    HOME_AWAY: (home, away) => home !== away,
    DRAW_AWAY: (home, away) => home <= away,
    OVER_2_5: (home, away) => home + away > 2.5,
    UNDER_2_5: (home, away) => home + away < 2.5,
};

type MatchWithOdds = Pick<Match, "oddsHome" | "oddsDraw" | "oddsAway" | "oddsOver25" | "oddsUnder25">;

/** Double chance is not stored: covering two outcomes evenly is worth a*b / (a + b). */
export function eitherOdds(a: Prisma.Decimal | null, b: Prisma.Decimal | null): Prisma.Decimal | null {
    return a && b && a.mul(b).div(a.add(b));
}

/** With a clear favourite, double chance can come out at 1.00 or less: such a pick is absent. */
export function oddsText<P extends string>(odds: Record<P, Prisma.Decimal | null>): Partial<Record<P, string>> {
    const picks = Object.entries<Prisma.Decimal | null>(odds);
    return Object.fromEntries(picks.flatMap(([pick, o]) => (o?.gte("1.005") ? [[pick, o.toFixed(2)]] : []))) as Partial<Record<P, string>>;
}

export function matchOdds(m: MatchWithOdds): MatchOddsText {
    const odds: Record<BetPick, Prisma.Decimal | null> = {
        HOME: m.oddsHome,
        DRAW: m.oddsDraw,
        AWAY: m.oddsAway,
        HOME_DRAW: eitherOdds(m.oddsHome, m.oddsDraw),
        HOME_AWAY: eitherOdds(m.oddsHome, m.oddsAway),
        DRAW_AWAY: eitherOdds(m.oddsDraw, m.oddsAway),
        OVER_2_5: m.oddsOver25,
        UNDER_2_5: m.oddsUnder25,
    };
    return oddsText(odds);
}
