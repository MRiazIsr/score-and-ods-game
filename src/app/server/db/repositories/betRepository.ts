import { Prisma, type BetPick, type BetRound, type Match, type MatchStatus, type Team } from "@prisma/client";
import { matchOdds } from "@/app/server/services/betMarkets";
import { settleSlip } from "@/app/server/services/betSettlement";
import { prisma } from "../client";

/** Everyone starts a season with it. Not stored: a change applies to the running seasons too. */
export const SEASON_BUDGET = 5000;
export const ROUND_BUDGET = 1000;
const HOUR = 3_600_000;
const OPEN_AHEAD_MS = 72 * HOUR;
/** Older odds may be far from the market, so betting closes until the next refresh. */
const ODDS_MAX_AGE_MS = 12 * HOUR;
const OPEN_STATUSES: MatchStatus[] = ["SCHEDULED", "TIMED"];

export interface PickInput {
    matchId: number;
    pick: BetPick;
    /** The odds the player saw, as text with two decimals. */
    odds: string;
}

/** One pick is a single, more are an express. */
export interface SlipInput {
    stake: number;
    picks: PickInput[];
}

export type PlaceResult = { ok: true } | { ok: false; reason: "invalid" | "closed" | "oddsChanged" | "insufficient" };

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

type MatchWithTeams = Match & { homeTeam: Team; awayTeam: Team };
type OpenRound = BetRound & { matches: MatchWithTeams[] };

/** Matches that can be bet on right now. */
function bettableWhere(now: Date): Prisma.MatchWhereInput {
    return {
        utcDate: { gt: now },
        status: { in: OPEN_STATUSES },
        oddsHome: { not: null },
        oddsDraw: { not: null },
        oddsAway: { not: null },
        competition: { oddsSyncedAt: { gte: new Date(now.getTime() - ODDS_MAX_AGE_MS) } },
    };
}

/** stage + matchday: Champions League knockout legs reuse matchdays 1 and 2, and the final has none. */
const roundKey = (m: { stage: string | null; matchday: number | null }) => ({
    stage: m.stage ?? "",
    matchday: m.matchday ?? 0,
});

function sumBank(roundBudgets: number, slips: { stake: number; payout: number | null }[]): Bank {
    let inPlay = 0;
    let profit = 0;
    for (const s of slips) {
        if (s.payout === null) inPlay += s.stake;
        else profit += s.payout - s.stake;
    }
    return { bank: SEASON_BUDGET + roundBudgets + profit - inPlay, inPlay, profit };
}

async function bankOf(tx: Prisma.TransactionClient, userId: string, seasonId: string): Promise<Bank> {
    const [grants, slips] = await Promise.all([
        tx.betRound.aggregate({ _sum: { budget: true }, where: { seasonId } }),
        tx.betSlip.findMany({ where: { userId, round: { seasonId } }, select: { stake: true, payout: true } }),
    ]);
    return sumBank(grants._sum.budget ?? 0, slips);
}

export const betRepository = {
    /**
     * Opens the nearest round of each season as soon as it has odds, and any other round 3 days
     * before a match of it, so a rescheduled match cannot hold the next round back.
     * A round opens, and grants its budget, once.
     */
    async openRounds(now: Date = new Date()): Promise<number> {
        const matches = await prisma.match.findMany({
            where: bettableWhere(now),
            select: { seasonId: true, stage: true, matchday: true, utcDate: true },
            orderBy: { utcDate: "asc" },
        });
        const soon = new Date(now.getTime() + OPEN_AHEAD_MS);
        const opening = matches.filter(
            (m) => m.utcDate <= soon || m === matches.find((first) => first.seasonId === m.seasonId),
        );
        const { count } = await prisma.betRound.createMany({
            data: opening.map((m) => ({ seasonId: m.seasonId, ...roundKey(m), budget: ROUND_BUDGET, openedAt: now })),
            skipDuplicates: true,
        });
        return count;
    },

    /**
     * Settles slips, and settles again when a score was corrected.
     * shortcut: re-reads every slip of the active seasons each hour, narrow it to recently changed matches once that gets slow.
     */
    async settleSlips(now: Date = new Date()): Promise<number> {
        const slips = await prisma.betSlip.findMany({
            where: { round: { season: { activeFor: { some: {} } } } },
            include: { legs: { include: { match: true } } },
        });
        const updates = [];
        for (const slip of slips) {
            const payout = settleSlip(
                slip.stake,
                slip.legs.map(({ pick, odds, match }) => ({
                    pick,
                    odds,
                    status: match.status,
                    home: match.homeScoreReg ?? match.homeScoreFt,
                    away: match.awayScoreReg ?? match.awayScoreFt,
                })),
            );
            if (payout === slip.payout) continue;
            updates.push(
                prisma.betSlip.update({
                    where: { id: slip.id },
                    data: { payout, settledAt: payout === null ? null : now },
                }),
            );
        }
        if (updates.length > 0) await prisma.$transaction(updates);
        return updates.length;
    },

    /** Places all the slips or none of them. */
    async placeSlips(
        userId: string,
        roundId: string,
        slips: SlipInput[],
        now: Date = new Date(),
    ): Promise<PlaceResult> {
        const valid = ({ stake, picks }: SlipInput) =>
            Number.isInteger(stake) &&
            stake >= 1 &&
            picks.length > 0 &&
            new Set(picks.map((p) => p.matchId)).size === picks.length;
        if (slips.length === 0 || !slips.every(valid)) return { ok: false, reason: "invalid" };
        const picks = slips.flatMap((s) => s.picks);
        const matchIds = [...new Set(picks.map((p) => p.matchId))];

        return prisma.$transaction(async (tx): Promise<PlaceResult> => {
            // Serialises the bets of one player: parallel requests cannot spend the same coins.
            await tx.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;

            const round = await tx.betRound.findUnique({ where: { id: roundId } });
            if (!round) return { ok: false, reason: "invalid" };

            const matches = await tx.match.findMany({
                where: { AND: [bettableWhere(now), { id: { in: matchIds }, seasonId: round.seasonId }] },
            });
            const inRound = matches.filter((m) => {
                const key = roundKey(m);
                return key.stage === round.stage && key.matchday === round.matchday;
            });
            if (inRound.length !== matchIds.length) return { ok: false, reason: "closed" };

            const current = new Map(inRound.map((m) => [m.id, matchOdds(m)]));
            if (picks.some((p) => current.get(p.matchId)![p.pick] !== p.odds)) return { ok: false, reason: "oddsChanged" };

            const { bank } = await bankOf(tx, userId, round.seasonId);
            if (slips.reduce((sum, s) => sum + s.stake, 0) > bank) return { ok: false, reason: "insufficient" };

            for (const slip of slips) {
                await tx.betSlip.create({
                    data: {
                        userId,
                        roundId,
                        stake: slip.stake,
                        createdAt: now,
                        legs: { create: slip.picks.map(({ matchId, pick, odds }) => ({ matchId, pick, odds })) },
                    },
                });
            }
            return { ok: true };
        });
    },

    async getBank(userId: string, seasonId: string): Promise<Bank> {
        return bankOf(prisma, userId, seasonId);
    },

    /** Open rounds that still have something to bet on, soonest first. */
    async findOpenRounds(seasonId: string, now: Date = new Date()): Promise<OpenRound[]> {
        const [rounds, matches] = await Promise.all([
            prisma.betRound.findMany({ where: { seasonId } }),
            prisma.match.findMany({
                where: { AND: [bettableWhere(now), { seasonId }] },
                include: { homeTeam: true, awayTeam: true },
                orderBy: [{ utcDate: "asc" }, { id: "asc" }],
            }),
        ]);
        const open = new Map<string, OpenRound>();
        for (const m of matches) {
            const key = roundKey(m);
            const round = rounds.find((r) => r.stage === key.stage && r.matchday === key.matchday);
            if (!round) continue;
            const entry = open.get(round.id) ?? { ...round, matches: [] };
            entry.matches.push(m);
            open.set(round.id, entry);
        }
        return [...open.values()];
    },

    async findSlips(userId: string, seasonId: string) {
        return prisma.betSlip.findMany({
            where: { userId, round: { seasonId } },
            include: {
                round: true,
                legs: {
                    include: { match: { include: { homeTeam: true, awayTeam: true } } },
                    orderBy: [{ match: { utcDate: "asc" } }, { matchId: "asc" }],
                },
            },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        });
    },

    /** Players with at least one slip, best profit first. Open slips do not move anyone down. */
    async getLeaderboard(seasonId: string): Promise<BetLeaderboardRow[]> {
        const [grants, users] = await Promise.all([
            prisma.betRound.aggregate({ _sum: { budget: true }, where: { seasonId } }),
            prisma.user.findMany({
                where: { isBanned: false, isDeleted: false, betSlips: { some: { round: { seasonId } } } },
                select: {
                    id: true,
                    username: true,
                    tag: true,
                    betSlips: { where: { round: { seasonId } }, select: { stake: true, payout: true } },
                },
            }),
        ]);
        return users
            .map((u) => {
                const settled = u.betSlips.filter((s) => s.payout !== null);
                return {
                    userId: u.id,
                    username: u.username,
                    tag: u.tag,
                    ...sumBank(grants._sum.budget ?? 0, u.betSlips),
                    won: settled.filter((s) => s.payout! > s.stake).length,
                    settled: settled.length,
                };
            })
            .sort((a, b) => b.profit - a.profit || b.won - a.won || a.username.localeCompare(b.username));
    },
};
