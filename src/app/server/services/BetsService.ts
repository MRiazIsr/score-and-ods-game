import type { BetPick, Match, Team } from "@prisma/client";
import type { BoardData, BoardTeam } from "@/app/client/components/bets/BetsBoard";
import { betRepository } from "@/app/server/db/repositories/betRepository";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchOdds } from "@/app/server/services/betMarkets";
import { MAX_PAYOUT } from "@/app/server/services/betSettlement";

const team = (t: Team): BoardTeam => ({ name: t.shortName ?? t.name, crest: t.crestUrl ?? "" });

/** "2:1", of regular time. */
function score(m: Match): string | null {
    const home = m.homeScoreReg ?? m.homeScoreFt;
    const away = m.awayScoreReg ?? m.awayScoreFt;
    return m.status === "FINISHED" && home !== null && away !== null ? `${home}:${away}` : null;
}

export class BetsService {
    /** Everything on the bets page, or null before the season is loaded. `label` names a round. */
    async getBetsData(
        competitionId: number,
        userId: string,
        label: (round: { stage: string; matchday: number }) => string,
    ): Promise<BoardData<BetPick> | null> {
        const seasonId = (await competitionRepository.findById(competitionId))?.activeSeasonId;
        if (!seasonId) return null;

        const [bank, rounds, slips, leaderboard] = await Promise.all([
            betRepository.getBank(userId, seasonId),
            betRepository.findOpenRounds(seasonId),
            betRepository.findSlips(userId, seasonId),
            betRepository.getLeaderboard(seasonId),
        ]);

        return {
            bank,
            maxPayout: MAX_PAYOUT,
            rounds: rounds.map((r) => ({
                id: r.id,
                label: label(r),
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
                roundLabel: label(s.round),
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
                    void: l.match.status === "CANCELED",
                    score: score(l.match),
                })),
            })),
            leaderboard,
        };
    }
}
