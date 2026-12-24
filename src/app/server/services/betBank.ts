/** Everyone starts a season with it. Not stored: a change applies to the running seasons too. */
export const SEASON_BUDGET = 5000;
export const ROUND_BUDGET = 1000;

export interface Bank {
    bank: number;
    inPlay: number;
    profit: number;
}

export interface BetLeaderboardRow extends Bank {
    userId: string;
    username: string;
    tag: string | null;
    won: number;
    settled: number;
}

/** `payout` is null while the slip is not settled. */
interface SlipMoney {
    stake: number;
    payout: number | null;
}

/** Computed from the grants of the opened rounds and the slips, never stored. */
export function sumBank(grants: number, slips: SlipMoney[]): Bank {
    let inPlay = 0;
    let profit = 0;
    for (const s of slips) {
        if (s.payout === null) inPlay += s.stake;
        else profit += s.payout - s.stake;
    }
    return { bank: SEASON_BUDGET + grants + profit - inPlay, inPlay, profit };
}

/** Best profit first. Open slips do not move anyone down. */
export function leaderboardRows(
    grants: number,
    users: { id: string; username: string; tag: string | null; slips: SlipMoney[] }[],
): BetLeaderboardRow[] {
    return users
        .map(({ id, username, tag, slips }) => {
            const settled = slips.filter((s) => s.payout !== null);
            const won = settled.filter((s) => s.payout! > s.stake).length;
            return { userId: id, username, tag, ...sumBank(grants, slips), won, settled: settled.length };
        })
        .sort((a, b) => b.profit - a.profit || b.won - a.won || a.username.localeCompare(b.username));
}
