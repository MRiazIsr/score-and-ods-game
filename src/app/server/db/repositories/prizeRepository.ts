import { Prisma, type MatchStatus, type PrizePeriodKind } from "@prisma/client";
import { bestFirst, countedMatches, countedPredictions, type LeaguePart, leaguePlayers, standing, type TableLeague } from "@/app/server/modules/leagues/table";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { rulesOf } from "@/app/server/modules/scoring";
import { forPrizes, type Prize, type Standing } from "@/app/server/services/leaguePrizes";
import { prisma } from "../client";

// Days are "YYYY-MM-DD", see services/leaguePrizes.ts.

export interface PeriodData {
    kind: PrizePeriodKind;
    /** WEEK: the Monday of the first week not closed yet. */
    from: string;
    /** NULL: a week that repeats, or a season. */
    to: string | null;
    tournament: TournamentCode | null;
    season: string | null;
    prizes: Prize[];
}
export type Period = PeriodData & { id: string };
export interface PeriodChange { create?: PeriodData[]; update?: { id: string; data: Partial<PeriodData> }[]; remove?: string[] }

export interface PrizeLeague extends TableLeague { note: string | null }
/** What a ranking counts: the games of some days, in all tournaments of the league, or one season of one of them. */
export type PrizePart = { from: string; to: string } | { tournament: TournamentCode; season: string };
export interface Ranked extends Standing { userId: string; name: string; widget: boolean; email: string | null }
export interface AwardData {
    kind: PrizePeriodKind;
    from: string;
    to: string;
    tournament: TournamentCode | null;
    userId: string;
    name: string;
    place: number;
    fromBottom: boolean;
    prize: string;
    /** Of a player of the widget. For the owner of the league alone. */
    email: string | null;
}
export type Award = AwardData & { id: string; handedAt: Date | null; createdAt: Date };

export const prizePictures = (periods: Period[]) => periods.flatMap((p) => p.prizes.flatMap((prize) => prize.picture ?? []));

const day = (date: Date) => date.toISOString().slice(0, 10);

const columns = (data: Partial<PeriodData>) => ({
    ...data,
    from: data.from === undefined ? undefined : new Date(data.from),
    to: data.to === undefined || data.to === null ? data.to : new Date(data.to),
    prizes: data.prizes as Prisma.InputJsonValue | undefined,
});

const award = (row: Prisma.PrizeAwardGetPayload<object>): Award => ({
    id: row.id, kind: row.kind, from: day(row.from), to: day(row.to), tournament: row.tournament as TournamentCode | null,
    userId: row.userId, name: row.name, place: row.place, fromBottom: row.fromBottom, prize: row.prize, email: row.email,
    handedAt: row.handedAt, createdAt: row.createdAt,
});

/** The awards players see: a winner who was hidden or banned later is left out. */
const visible = (leagueId: string): Prisma.PrizeAwardWhereInput => ({
    leagueId,
    user: { isBanned: false, isDeleted: false, bansGot: { none: { leagueId } }, channelPlayerships: { none: { leagueId, hidden: true } } },
});

const partsOf = (league: PrizeLeague, part: PrizePart): LeaguePart[] =>
    "tournament" in part ? [part] : league.tournaments.map((tournament) => ({ tournament, ...part }));

/** Returns the names of the pictures no prize of the league has any more. */
async function apply(tx: Prisma.TransactionClient, leagueId: string, before: Period[], { create = [], update = [], remove = [] }: PeriodChange): Promise<string[]> {
    for (const data of create) await tx.prizePeriod.create({ data: { ...(columns(data) as Prisma.PrizePeriodUncheckedCreateInput), leagueId } });
    for (const { id, data } of update) await tx.prizePeriod.update({ where: { id, leagueId }, data: columns(data) });
    if (remove.length) await tx.prizePeriod.deleteMany({ where: { id: { in: remove }, leagueId } });
    const kept = prizePictures(await prizeRepository.periods(leagueId, tx));
    return prizePictures(before).filter((key) => !kept.includes(key));
}

export const prizeRepository = {
    async league(leagueId: string): Promise<PrizeLeague | null> {
        const found = await prisma.privateLeague.findUnique({
            where: { id: leagueId },
            select: { prizeNote: true, scoring: true, chosenFrom: true, tournaments: { select: { code: true } }, channel: { select: { isOn: true } } },
        });
        return found && {
            tournaments: tournamentCodes(found.tournaments.map((t) => t.code)),
            channel: found.channel?.isOn ?? false,
            rules: rulesOf(found.scoring),
            chosenFrom: found.chosenFrom,
            note: found.prizeNote,
        };
    },

    /** The oldest first. */
    async periods(leagueId: string, db: Prisma.TransactionClient = prisma): Promise<Period[]> {
        const rows = await db.prizePeriod.findMany({ where: { leagueId }, orderBy: [{ from: "asc" }, { createdAt: "asc" }] });
        return rows.map((r) => ({
            id: r.id, kind: r.kind, from: day(r.from), to: r.to && day(r.to),
            tournament: r.tournament as TournamentCode | null, season: r.season, prizes: r.prizes as unknown as Prize[],
        }));
    },

    /** Whether a period may still be running. A season that is over counts until it is closed. */
    async hasPeriods(leagueId: string, today: string): Promise<boolean> {
        return (await prisma.prizePeriod.count({ where: { leagueId, OR: [{ to: null }, { to: { gte: new Date(today) } }] } })) > 0;
    },

    /**
     * Changes the periods of a league of this owner. The league is locked, so two changes, or a change and a closing, cannot mix.
     * Returns the names of the pictures no prize has any more, or null when the league is not the owner's.
     */
    async change(leagueId: string, ownerId: string, decide: (periods: Period[]) => PeriodChange): Promise<string[] | null> {
        return prisma.$transaction(async (tx) => {
            const own = await tx.$queryRaw<unknown[]>`
                SELECT 1 FROM "private_leagues" WHERE "id" = ${leagueId}::uuid AND "owner_id" = ${ownerId}::uuid FOR UPDATE`;
            if (!own.length) return null;
            const periods = await this.periods(leagueId, tx);
            return apply(tx, leagueId, periods, decide(periods));
        });
    },

    async setNote(leagueId: string, ownerId: string, note: string | null): Promise<boolean> {
        return (await prisma.privateLeague.updateMany({ where: { id: leagueId, ownerId }, data: { prizeNote: note } })).count === 1;
    },

    /**
     * Those who take part in this part and can get a prize, best first: the order of the league's table, and players equal in everything by the date of joining.
     * Hidden, banned and deleted players are not among them.
     */
    async ranking(leagueId: string, league: PrizeLeague, part: PrizePart): Promise<Ranked[]> {
        return forPrizes(await prisma.$queryRaw<Ranked[]>`
            SELECT p.user_id AS "userId", p.name, u.widget_league_id IS NOT NULL AS widget, u.widget_email AS email, ${standing}
            FROM ${leaguePlayers(leagueId, league)} p
            JOIN users u ON u.id = p.user_id
            JOIN (${countedPredictions(leagueId, league, partsOf(league, part))}) s ON s.user_id = p.user_id
            WHERE NOT p.hidden
            GROUP BY p.user_id, p.name, p.joined_at, u.id
            ORDER BY ${bestFirst}`);
    },

    /** The games of these days, for periodCanClose. */
    async periodGames(leagueId: string, league: PrizeLeague, days: { from: string; to: string }): Promise<{ status: MatchStatus; scored: boolean }[]> {
        const games = countedMatches(leagueId, league, partsOf(league, days)).map((s) => Prisma.sql`
            SELECT n.status::text AS status, NOT EXISTS (SELECT 1 FROM ${s.predictions} WHERE ${s.on} AND pr.points_awarded IS NULL) AS scored
            FROM ${s.matches}
            WHERE ${s.where}`);
        return prisma.$queryRaw(Prisma.join(games, " UNION ALL "));
    },

    async leaguesWithPeriods(): Promise<string[]> {
        const rows = await prisma.prizePeriod.findMany({ distinct: ["leagueId"], select: { leagueId: true } });
        return rows.map((r) => r.leagueId);
    },

    /**
     * Closes one period: its winners are stored and its row moves on, in one transaction with the league locked,
     * so a second run finds it closed. Returns the names of the pictures no prize has any more, or null when `decide` finds nothing to close.
     */
    async closeStep(leagueId: string, decide: (periods: Period[]) => Promise<{ awards: AwardData[]; change: PeriodChange } | null>): Promise<string[] | null> {
        return prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT 1 FROM "private_leagues" WHERE "id" = ${leagueId}::uuid FOR UPDATE`;
            const periods = await this.periods(leagueId, tx);
            const step = await decide(periods);
            if (!step) return null;
            await tx.prizeAward.createMany({ data: step.awards.map((a) => ({ ...a, leagueId, from: new Date(a.from), to: new Date(a.to) })) });
            return apply(tx, leagueId, periods, step.change);
        }, { timeout: 60_000 }); // the ranking of a big league takes seconds
    },

    /** The winners of the last closed period of each kind, of a season for each tournament. */
    async lastAwards(leagueId: string): Promise<Award[]> {
        const last = await prisma.prizeAward.groupBy({ by: ["kind", "tournament"], where: visible(leagueId), _max: { to: true } });
        if (!last.length) return [];
        const rows = await prisma.prizeAward.findMany({
            where: { ...visible(leagueId), OR: last.map((l) => ({ kind: l.kind, tournament: l.tournament, to: l._max.to! })) },
            orderBy: [{ fromBottom: "asc" }, { place: "asc" }],
        });
        return rows.map(award);
    },

    async awardsSince(leagueId: string, userId: string, since: Date): Promise<Award[]> {
        const rows = await prisma.prizeAward.findMany({ where: { ...visible(leagueId), userId, createdAt: { gte: since } }, orderBy: { to: "desc" } });
        return rows.map(award);
    },

    async hasAwards(leagueId: string): Promise<boolean> {
        return (await prisma.prizeAward.findFirst({ where: visible(leagueId), select: { id: true } })) !== null;
    },

    /** How many cups of each place and how many candies each winner has collected. */
    async markCounts(leagueId: string): Promise<{ userId: string; place: number; fromBottom: boolean; count: number }[]> {
        const rows = await prisma.prizeAward.groupBy({
            by: ["userId", "place", "fromBottom"],
            where: { ...visible(leagueId), OR: [{ fromBottom: true }, { place: { lte: 3 } }] },
            _count: true,
        });
        return rows.map(({ _count, ...row }) => ({ ...row, count: _count }));
    },

    /**
     * For the owner: everyone who won, also those hidden or banned since. Those still to be handed over come first.
     * `telegram`: the winner plays from Telegram.
     */
    async awardsForOwner(leagueId: string, ownerId: string): Promise<(Award & { telegram: boolean })[]> {
        const find = async (handed: boolean, take: number) =>
            (await prisma.prizeAward.findMany({
                where: { leagueId, league: { ownerId }, handedAt: handed ? { not: null } : null },
                include: { user: { select: { telegramId: true } } },
                orderBy: [{ to: "desc" }, { fromBottom: "asc" }, { place: "asc" }],
                take,
            })).map((row) => ({ ...award(row), telegram: row.user.telegramId !== null }));
        const open = await find(false, 200);
        // shortcut: the newest 200 of each only, add pages when an owner has more
        return [...open, ...(await find(true, 200))];
    },

    async setHanded(leagueId: string, ownerId: string, awardId: string, handed: boolean): Promise<boolean> {
        const { count } = await prisma.prizeAward.updateMany({
            where: { id: awardId, leagueId, league: { ownerId } },
            data: { handedAt: handed ? new Date() : null },
        });
        return count === 1;
    },
};
