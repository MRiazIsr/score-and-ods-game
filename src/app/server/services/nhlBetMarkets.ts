import type { NhlBetPick, NhlGame, Prisma } from "@prisma/client";
import { eitherOdds, oddsText, PICK_WINS } from "@/app/server/services/betMarkets";
import type { Outcome } from "@/app/server/services/betSettlement";

/** Odds as text with two decimals. A pick that cannot be bet on is absent. */
export type NhlOddsText = Partial<Record<NhlBetPick, string>>;

export function nhlGameOdds(
    game: Pick<NhlGame, "oddsHome" | "oddsDraw" | "oddsAway" | "totalLine" | "oddsOver" | "oddsUnder">,
): NhlOddsText {
    const { oddsHome, oddsDraw, oddsAway, totalLine } = game;
    return oddsText<NhlBetPick>({
        HOME: oddsHome,
        DRAW: oddsDraw,
        AWAY: oddsAway,
        HOME_DRAW: eitherOdds(oddsHome, oddsDraw),
        HOME_AWAY: eitherOdds(oddsHome, oddsAway),
        DRAW_AWAY: eitherOdds(oddsDraw, oddsAway),
        OVER: totalLine && game.oddsOver,
        UNDER: totalLine && game.oddsUnder,
    });
}

/**
 * The winner counts by regulation, the total by the final score: this is what the prices are made for.
 * With the total of regulation, "under 6.5" would win in 62% of the games instead of 53%.
 */
export function nhlOutcome(
    pick: NhlBetPick,
    line: Prisma.Decimal | null,
    game: Pick<NhlGame, "status" | "homeScore" | "awayScore" | "homeScoreReg" | "awayScoreReg">,
): Outcome {
    if (game.status === "CANCELED") return "void";
    const { homeScore, awayScore, homeScoreReg, awayScoreReg } = game;
    if (game.status !== "FINISHED" || homeScore === null || awayScore === null || homeScoreReg === null || awayScoreReg === null) return "open";

    if (pick !== "OVER" && pick !== "UNDER") return PICK_WINS[pick](homeScoreReg, awayScoreReg) ? "won" : "lost";
    if (line === null) return "void"; // never stored like this
    const difference = line.cmp(homeScore + awayScore); // 1: fewer goals than the line
    if (difference === 0) return "void";
    return (difference < 0) === (pick === "OVER") ? "won" : "lost";
}
