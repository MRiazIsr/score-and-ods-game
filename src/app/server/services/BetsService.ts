import type { BetPick, Match, Team } from "@prisma/client";
import { betRepository, ROUND_BUDGET, SEASON_BUDGET, type Bank, type BetLeaderboardRow } from "@/app/server/db/repositories/betRepository";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchOdds, type MatchOddsText } from "@/app/server/services/betMarkets";
import { MAX_PAYOUT } from "@/app/server/services/betSettlement";

export interface BetTeam {
    name: string;
    crest: string;
}

export interface BetMatch {
    id: number;
    utcDate: string;
    home: BetTeam;
    away: BetTeam;
    /** Text with two decimals, sent back as it is when the slip is placed. */
    odds: MatchOddsText;
}

export interface BetRoundView {
    id: string;
    stage: string;
    matchday: number;
    matches: BetMatch[];
}

export interface BetSlipView {
    id: string;
    stage: string;
    matchday: number;
    stake: number;
    payout: number | null;
    odds: string[];
    legs: {
        matchId: number;
        home: string;
        away: string;
        utcDate: string;
        pick: BetPick;
        odds: string;
        cancelled: boolean;
        score: { home: number; away: number } | null;
    }[];
}

export interface BetsData {
    seasonBudget: number;
    roundBudget: number;
    maxPayout: number;
    bank: Bank;
    rounds: BetRoundView[];
    slips: BetSlipView[];
    leaderboard: BetLeaderboardRow[];
}

const team = (t: Team): BetTeam => ({ name: t.shortName ?? t.name, crest: t.crestUrl ?? "" });

function score(m: Match): { home: number; away: number } | null {
    const home = m.homeScoreReg ?? m.homeScoreFt;
    const away = m.awayScoreReg ?? m.awayScoreFt;
    return m.status === "FINISHED" && home !== null && away !== null ? { home, away } : null;
}

export class BetsService {
    async getBetsData(competitionId: number, userId: string): Promise<BetsData | null> {
        const seasonId = (await competitionRepository.findById(competitionId))?.activeSeasonId;
        if (!seasonId) return null;

        const [bank, rounds, slips, leaderboard] = await Promise.all([
            betRepository.getBank(userId, seasonId),
            betRepository.findOpenRounds(seasonId),
            betRepository.findSlips(userId, seasonId),
            betRepository.getLeaderboard(seasonId),
        ]);

        return {
            seasonBudget: SEASON_BUDGET,
            roundBudget: ROUND_BUDGET,
            maxPayout: MAX_PAYOUT,
            bank,
            rounds: rounds.map((r) => ({
                id: r.id,
                stage: r.stage,
                matchday: r.matchday,
                matches: r.matches.map((m) => ({
                    id: m.id,
                    utcDate: m.utcDate.toISOString(),
                    home: team(m.homeTeam),
                    away: team(m.awayTeam),
                    odds: matchOdds(m),
                })),
            })),
            slips: slips.map((s) => ({
                id: s.id,
                stage: s.round.stage,
                matchday: s.round.matchday,
                stake: s.stake,
                payout: s.payout,
                odds: s.legs.filter((l) => l.match.status !== "CANCELED").map((l) => l.odds.toFixed(2)),
                legs: s.legs.map((l) => ({
                    matchId: l.matchId,
                    home: team(l.match.homeTeam).name,
                    away: team(l.match.awayTeam).name,
                    utcDate: l.match.utcDate.toISOString(),
                    pick: l.pick,
                    odds: l.odds.toFixed(2),
                    cancelled: l.match.status === "CANCELED",
                    score: score(l.match),
                })),
            })),
            leaderboard,
        };
    }
}
