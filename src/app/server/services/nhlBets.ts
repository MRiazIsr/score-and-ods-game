import type { NhlBetPick, NhlGame } from "@prisma/client";
import type { BoardRound, BoardSlip } from "@/app/client/components/bets/BetsBoard";
import { nhlBetRepository } from "@/app/server/db/repositories/nhlBetRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import type { Bank, BetLeaderboardRow } from "@/app/server/services/betBank";
import { MAX_PAYOUT } from "@/app/server/services/betSettlement";
import { nhlGameOdds, nhlOutcome } from "@/app/server/services/nhlBetMarkets";

export interface NhlBetsData {
    bank: Bank;
    maxPayout: number;
    rounds: BoardRound<NhlBetPick>[];
    slips: BoardSlip<NhlBetPick>[];
    leaderboard: BetLeaderboardRow[];
}

type DbSlip = Awaited<ReturnType<typeof nhlBetRepository.findSlips>>[number];
type WeekLabel = (week: number) => string;

/** "3:3 (4:3)": regulation, and the final score when it differs. */
function score(g: Pick<NhlGame, "status" | "homeScore" | "awayScore" | "homeScoreReg" | "awayScoreReg">): string | null {
    if (g.status !== "FINISHED" || g.homeScoreReg === null || g.awayScoreReg === null) return null;
    const regulation = `${g.homeScoreReg}:${g.awayScoreReg}`;
    const final = `${g.homeScore}:${g.awayScore}`;
    return final === regulation ? regulation : `${regulation} (${final})`;
}

export function toSlip(slip: DbSlip, weekLabel: WeekLabel): BoardSlip<NhlBetPick> {
    const legs = slip.legs.map(({ gameId, pick, line, odds, game }) => ({
        matchId: gameId,
        home: game.homeTeam.shortName,
        away: game.awayTeam.shortName,
        utcDate: game.startsAt.toISOString(),
        pick,
        line: line?.toFixed(1),
        odds: odds.toFixed(2),
        void: nhlOutcome(pick, line, game) === "void",
        score: score(game),
    }));
    return {
        id: slip.id,
        roundLabel: weekLabel(slip.round.week),
        stake: slip.stake,
        payout: slip.payout,
        odds: legs.filter((l) => !l.void).map((l) => l.odds),
        legs,
    };
}

/** Everything on the bets page, or null before the first schedule is loaded. `label` names a week by its number and Monday; a week whose games were all moved away has none. */
export async function getNhlBets(userId: string, label: (week: number, start: string | null) => string): Promise<NhlBetsData | null> {
    const season = await nhlRepository.currentSeason();
    if (season === null) return null;
    const [weeks, bank, rounds, slips, leaderboard] = await Promise.all([
        nhlRepository.weeks(season),
        nhlBetRepository.getBank(userId, season),
        nhlBetRepository.findOpenRounds(season),
        nhlBetRepository.findSlips(userId, season),
        nhlBetRepository.getLeaderboard(season),
    ]);
    const starts = new Map(weeks.map((w) => [w.week, w.start]));
    const weekLabel: WeekLabel = (week) => label(week, starts.get(week) ?? null);
    return {
        bank,
        maxPayout: MAX_PAYOUT,
        rounds: rounds.map((r) => ({
            id: r.id,
            label: weekLabel(r.week),
            matches: r.games.map((g) => ({
                id: g.id,
                utcDate: g.startsAt.toISOString(),
                home: { name: g.homeTeam.shortName, crest: g.homeTeam.logoUrl },
                away: { name: g.awayTeam.shortName, crest: g.awayTeam.logoUrl },
                odds: nhlGameOdds(g),
                line: g.totalLine?.toFixed(1),
            })),
        })),
        slips: slips.map((s) => toSlip(s, weekLabel)),
        leaderboard,
    };
}
