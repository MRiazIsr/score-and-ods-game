import type { MatchStatus, NhlBetPick, NhlBetRound, Prisma } from "@prisma/client";
import type { PlaceResult } from "@/app/server/db/repositories/betRepository";
import { nhlRepository, type NhlGameWithTeams } from "@/app/server/db/repositories/nhlRepository";
import type { NhlOddsDay } from "@/app/server/modules/nhl/types";
import { leaderboardRows, ROUND_BUDGET, sumBank, type Bank, type BetLeaderboardRow } from "@/app/server/services/betBank";
import { settle } from "@/app/server/services/betSettlement";
import { nhlGameOdds, nhlOutcome } from "@/app/server/services/nhlBetMarkets";
import { prisma } from "../client";

/** Odds are read every hour. Older ones may be far from the market, so betting closes until the next answer. */
const ODDS_MAX_AGE_MS = 3 * 3_600_000;
const OPEN_STATUSES: MatchStatus[] = ["SCHEDULED", "TIMED"];

export interface NhlPickInput {
    gameId: number;
    pick: NhlBetPick;
    /** The odds and the line the player saw, as text. The line belongs to OVER and UNDER only. */
    odds: string;
    line: string | null;
}

/** One pick is a single, more are an express. */
export interface NhlSlipInput {
    stake: number;
    picks: NhlPickInput[];
}

type OpenNhlRound = NhlBetRound & { games: NhlGameWithTeams[] };

const toCome = (now: Date): Prisma.NhlGameWhereInput => ({ startsAt: { gt: now }, status: { in: OPEN_STATUSES } });

/** Games that can be bet on right now. */
const bettable = (now: Date): Prisma.NhlGameWhereInput => ({
    ...toCome(now),
    oddsHome: { not: null },
    oddsDraw: { not: null },
    oddsAway: { not: null },
    oddsAt: { gte: new Date(now.getTime() - ODDS_MAX_AGE_MS) },
});

const isTotal = (pick: NhlBetPick) => pick === "OVER" || pick === "UNDER";

async function bankOf(tx: Prisma.TransactionClient, userId: string, season: number): Promise<Bank> {
    const [grants, slips] = await Promise.all([
        tx.nhlBetRound.aggregate({ _sum: { budget: true }, where: { season } }),
        tx.nhlBetSlip.findMany({ where: { userId, round: { season } }, select: { stake: true, payout: true } }),
    ]);
    return sumBank(grants._sum.budget ?? 0, slips);
}

export const nhlBetRepository = {
    /**
     * Stores the odds of the games of that day that have not started; all others to come lose theirs. Returns the number of games with odds.
     * The day matters: a game that was moved can still be listed on its old day, with old prices.
     */
    async saveOdds({ date, updatedAt, odds }: NhlOddsDay, now: Date = new Date()): Promise<number> {
        const gameDate = new Date(date);
        const oddsAt = updatedAt && updatedAt < now ? updatedAt : now;
        const [, ...saved] = await prisma.$transaction([
            prisma.nhlGame.updateMany({
                where: { ...toCome(now), oddsAt: { not: null }, NOT: { gameDate, id: { in: [...odds.keys()] } } },
                data: { oddsHome: null, oddsDraw: null, oddsAway: null, totalLine: null, oddsOver: null, oddsUnder: null, oddsAt: null },
            }),
            ...[...odds].map(([id, { home, draw, away, total }]) =>
                prisma.nhlGame.updateMany({
                    where: { ...toCome(now), id, gameDate },
                    data: {
                        oddsHome: home, oddsDraw: draw, oddsAway: away, oddsAt,
                        totalLine: total?.line ?? null, oddsOver: total?.over ?? null, oddsUnder: total?.under ?? null,
                    },
                }),
            ),
        ]);
        return saved.reduce((sum, { count }) => sum + count, 0);
    },

    /** Opens every week that has a game to bet on. A week opens, and grants its budget, once. */
    async openWeeks(now: Date = new Date()): Promise<number> {
        const weeks = await prisma.nhlGame.findMany({ where: bettable(now), select: { season: true, week: true }, distinct: ["season", "week"] });
        const { count } = await prisma.nhlBetRound.createMany({
            data: weeks.map((w) => ({ ...w, budget: ROUND_BUDGET, openedAt: now })),
            skipDuplicates: true,
        });
        return count;
    },

    /**
     * Settles slips, and settles again when a score was corrected or a game was cancelled or returned. Of earlier seasons only the open ones.
     * shortcut: re-reads every slip of the season each hour, narrow it to recently changed games once that gets slow.
     */
    async settleSlips(now: Date = new Date()): Promise<number> {
        const season = await nhlRepository.currentSeason();
        if (season === null) return 0;
        const slips = await prisma.nhlBetSlip.findMany({ where: { OR: [{ round: { season } }, { payout: null }] }, include: { legs: { include: { game: true } } } });
        const updates = slips.flatMap((slip) => {
            const payout = settle(slip.stake, slip.legs.map(({ pick, line, odds, game }) => ({ odds, outcome: nhlOutcome(pick, line, game) })));
            if (payout === slip.payout) return [];
            return [prisma.nhlBetSlip.update({ where: { id: slip.id }, data: { payout, settledAt: payout === null ? null : now } })];
        });
        if (updates.length > 0) await prisma.$transaction(updates);
        return updates.length;
    },

    /** Places all the slips or none of them. */
    async placeSlips(userId: string, roundId: string, slips: NhlSlipInput[], now: Date = new Date()): Promise<PlaceResult> {
        const valid = ({ stake, picks }: NhlSlipInput) =>
            Number.isInteger(stake) && stake >= 1 && picks.length > 0 && new Set(picks.map((p) => p.gameId)).size === picks.length;
        if (slips.length === 0 || !slips.every(valid)) return { ok: false, reason: "invalid" };
        const picks = slips.flatMap((s) => s.picks);
        const gameIds = [...new Set(picks.map((p) => p.gameId))];

        return prisma.$transaction(async (tx): Promise<PlaceResult> => {
            // Serialises the bets of one player: parallel requests cannot spend the same coins.
            await tx.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;

            const round = await tx.nhlBetRound.findUnique({ where: { id: roundId } });
            if (!round) return { ok: false, reason: "invalid" };

            const { season, week } = round;
            const games = await tx.nhlGame.findMany({ where: { ...bettable(now), id: { in: gameIds }, season, week } });
            if (games.length !== gameIds.length) return { ok: false, reason: "closed" };

            const current = new Map(games.map((g) => [g.id, { odds: nhlGameOdds(g), line: g.totalLine?.toFixed(1) }]));
            const changed = picks.some(({ gameId, pick, odds, line }) => {
                const game = current.get(gameId)!;
                return game.odds[pick] !== odds || (isTotal(pick) && game.line !== line);
            });
            if (changed) return { ok: false, reason: "oddsChanged" };

            const { bank } = await bankOf(tx, userId, season);
            if (slips.reduce((sum, s) => sum + s.stake, 0) > bank) return { ok: false, reason: "insufficient" };

            for (const { stake, picks } of slips) {
                await tx.nhlBetSlip.create({
                    data: {
                        userId,
                        roundId,
                        stake,
                        createdAt: now,
                        legs: { create: picks.map(({ gameId, pick, odds, line }) => ({ gameId, pick, odds, line: isTotal(pick) ? line : null })) },
                    },
                });
            }
            return { ok: true };
        });
    },

    async getBank(userId: string, season: number): Promise<Bank> {
        return bankOf(prisma, userId, season);
    },

    /** Open weeks that still have something to bet on, soonest first. */
    async findOpenRounds(season: number, now: Date = new Date()): Promise<OpenNhlRound[]> {
        const [rounds, games] = await Promise.all([
            prisma.nhlBetRound.findMany({ where: { season }, orderBy: { week: "asc" } }),
            prisma.nhlGame.findMany({
                where: { ...bettable(now), season },
                include: { homeTeam: true, awayTeam: true },
                orderBy: [{ startsAt: "asc" }, { id: "asc" }],
            }),
        ]);
        return rounds.map((r) => ({ ...r, games: games.filter((g) => g.week === r.week) })).filter((r) => r.games.length > 0);
    },

    async findSlips(userId: string, season: number) {
        return prisma.nhlBetSlip.findMany({
            where: { userId, round: { season } },
            include: {
                round: true,
                legs: {
                    include: { game: { include: { homeTeam: true, awayTeam: true } } },
                    orderBy: [{ game: { startsAt: "asc" } }, { gameId: "asc" }],
                },
            },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        });
    },

    /** Players with at least one slip, best profit first. */
    async getLeaderboard(season: number): Promise<BetLeaderboardRow[]> {
        const [grants, users] = await Promise.all([
            prisma.nhlBetRound.aggregate({ _sum: { budget: true }, where: { season } }),
            prisma.user.findMany({
                where: { isBanned: false, isDeleted: false, nhlBetSlips: { some: { round: { season } } } },
                select: {
                    id: true, username: true, tag: true,
                    nhlBetSlips: { where: { round: { season } }, select: { stake: true, payout: true } },
                },
            }),
        ]);
        return leaderboardRows(grants._sum.budget ?? 0, users.map(({ nhlBetSlips, ...user }) => ({ ...user, slips: nhlBetSlips })));
    },
};
