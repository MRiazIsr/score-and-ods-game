import { Prisma, type MatchStatus, type PrizePeriodKind } from "@prisma/client";
import { TOURNAMENTS, tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { forPrizes, type Prize, type Standing } from "@/app/server/services/leaguePrizes";
import { prisma } from "../client";
import { channelPlayers, type TableRow, widgetPlayers } from "./channelTableRepository";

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

export interface PrizeLeague { tournaments: TournamentCode[]; channel: boolean; note: string | null }
/** What a ranking counts: the games of some days, in all tournaments of the league, or one season of one of them. */
export type PrizePart = { from: string; to: string } | { tournament: TournamentCode; season: string };
/** What one tournament gives to a table: a season, some days, or everything. */
export type LeaguePart = { tournament: TournamentCode } & ({ season: string } | { from: string; to: string } | { all: true });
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

/** For the games of a part, football's and the NHL's apart: the table of games, always "n", the condition, and their predictions, "pr". */
function sources(leagueId: string, league: PrizeLeague, part: PrizePart | LeaguePart) {
    const codes = "tournament" in part ? [part.tournament] : league.tournaments;
    const found: { games: Prisma.Sql; where: Prisma.Sql; predictions: Prisma.Sql; on: Prisma.Sql }[] = [];
    if (codes.includes("NHL")) {
        const when = "all" in part ? Prisma.sql`true`
            : "season" in part ? Prisma.sql`n.season = ${Number(part.season)}`
            : Prisma.sql`n.game_date BETWEEN ${part.from}::date AND ${part.to}::date`;
        // A channel league counts only the games posted in the channel.
        const posted = league.channel
            ? Prisma.sql`AND EXISTS (SELECT 1 FROM channel_league_games g WHERE g.league_id = ${leagueId}::uuid AND g.game_id = n.id AND g.day IS NOT NULL)`
            : Prisma.empty;
        found.push({ games: Prisma.sql`nhl_games n`, where: Prisma.sql`${when} ${posted}`, predictions: Prisma.sql`nhl_predictions pr`, on: Prisma.sql`pr.game_id = n.id` });
    }
    const competitions = codes.flatMap((code) => TOURNAMENTS[code].competitionId ?? []);
    if (competitions.length) {
        const when = "all" in part ? Prisma.sql`true`
            : "season" in part ? Prisma.sql`n.season_id = ${part.season}::uuid`
            : Prisma.sql`n.utc_date >= ${part.from}::date AND n.utc_date < ${part.to}::date + 1`;
        found.push({
            games: Prisma.sql`matches n`,
            where: Prisma.sql`n.competition_id IN (${Prisma.join(competitions)}) AND ${when}`,
            predictions: Prisma.sql`user_predictions pr`,
            on: Prisma.sql`pr.match_id = n.id`,
        });
    }
    return found;
}

/** The predictions that count in this part, of anybody. */
const predictions = (leagueId: string, league: PrizeLeague, parts: (PrizePart | LeaguePart)[]) =>
    Prisma.join(parts.flatMap((part) => sources(leagueId, league, part)).map((s) => Prisma.sql`
        SELECT pr.user_id, pr.points_awarded, pr.points_rule
        FROM ${s.games} JOIN ${s.predictions} ON ${s.on}
        WHERE n.status::text NOT IN ('CANCELED', 'POSTPONED') AND ${s.where}`), " UNION ALL ");

/** Everybody in the league, with the names of its table. A channel league has none with a leading "@" from the site. */
const players = (leagueId: string, league: PrizeLeague) => league.channel
    ? Prisma.sql`(SELECT c.user_id, c.name, c.joined_at FROM ${channelPlayers(leagueId)} c WHERE NOT c.hidden)`
    : Prisma.sql`(
        SELECT m.user_id, COALESCE(NULLIF(u.tag, ''), '@' || u.username) AS name, m.joined_at
        FROM private_league_members m
        JOIN users u ON u.id = m.user_id AND NOT u.is_banned AND NOT u.is_deleted
        WHERE m.league_id = ${leagueId}::uuid
        UNION ALL
        SELECT w.user_id, w.name, w.joined_at FROM (${widgetPlayers(leagueId)}) w)`;

const standing = Prisma.sql`
    COALESCE(SUM(s.points_awarded), 0)::int AS points,
    COUNT(*) FILTER (WHERE s.points_rule = 'exact')::int AS exact,
    COUNT(*) FILTER (WHERE s.points_rule = 'goalDiff')::int AS difference,
    COUNT(*) FILTER (WHERE s.points_rule = 'outcome')::int AS outcome`;
const bestFirst = Prisma.sql`points DESC, exact DESC, difference DESC, outcome DESC, p.joined_at, p.user_id`;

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
            select: { prizeNote: true, tournaments: { select: { code: true } }, channel: { select: { id: true } } },
        });
        return found && {
            tournaments: tournamentCodes(found.tournaments.map((t) => t.code)),
            channel: found.channel !== null,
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
            FROM ${players(leagueId, league)} p
            JOIN users u ON u.id = p.user_id
            JOIN (${predictions(leagueId, league, [part])}) s ON s.user_id = p.user_id
            GROUP BY p.user_id, p.name, p.joined_at, u.id
            ORDER BY ${bestFirst}`);
    },

    /** The table of a league that is not of a channel: everybody in it, also without a prediction. */
    async leagueTable(leagueId: string, league: PrizeLeague, parts: LeaguePart[]): Promise<(TableRow & { widget: boolean })[]> {
        const counted = parts.length
            ? predictions(leagueId, league, parts)
            : Prisma.sql`SELECT NULL::uuid AS user_id, NULL::int AS points_awarded, NULL::text AS points_rule WHERE false`;
        const rows = await prisma.$queryRaw<Omit<TableRow & { widget: boolean }, "place">[]>`
            SELECT p.user_id AS "userId", p.name, u.widget_league_id IS NOT NULL AS widget, ${standing}
            FROM ${players(leagueId, league)} p
            JOIN users u ON u.id = p.user_id
            LEFT JOIN (${counted}) s ON s.user_id = p.user_id
            GROUP BY p.user_id, p.name, p.joined_at, u.id
            ORDER BY ${bestFirst}`;
        return rows.map((row, i) => ({ ...row, place: i + 1 }));
    },

    /** The games of these days, for periodCanClose. */
    async periodGames(leagueId: string, league: PrizeLeague, days: { from: string; to: string }): Promise<{ status: MatchStatus; scored: boolean }[]> {
        const games = sources(leagueId, league, days).map((s) => Prisma.sql`
            SELECT n.status::text AS status, NOT EXISTS (SELECT 1 FROM ${s.predictions} WHERE ${s.on} AND pr.points_awarded IS NULL) AS scored
            FROM ${s.games}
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

    /** Of the football season the prizes were added for. Undefined for the NHL, null when unknown: see seasonIsOver. */
    async seasonEnd(tournament: TournamentCode, season: string): Promise<string | null | undefined> {
        if (TOURNAMENTS[tournament].competitionId === null) return undefined;
        const found = await prisma.season.findUnique({ where: { id: season }, select: { endDate: true } });
        return found?.endDate ? day(found.endDate) : null;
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

    /** The season that is running now, or null when none is loaded. `endDate` is of football only, see seasonIsOver. */
    async currentSeason(tournament: TournamentCode): Promise<{ season: string; endDate?: string | null } | null> {
        const { competitionId } = TOURNAMENTS[tournament];
        if (competitionId === null) {
            const { _max } = await prisma.nhlGame.aggregate({ _max: { season: true } });
            return _max.season === null ? null : { season: String(_max.season) };
        }
        const found = await prisma.competition.findUnique({ where: { id: competitionId }, select: { activeSeason: true } });
        const season = found?.activeSeason;
        return season ? { season: season.id, endDate: season.endDate && day(season.endDate) } : null;
    },

    async seasonGames(tournament: TournamentCode, season: string): Promise<{ status: MatchStatus; day: string }[]> {
        if (TOURNAMENTS[tournament].competitionId === null) {
            const games = await prisma.nhlGame.findMany({ where: { season: Number(season) }, select: { status: true, gameDate: true } });
            return games.map((g) => ({ status: g.status, day: day(g.gameDate) }));
        }
        const matches = await prisma.match.findMany({ where: { seasonId: season }, select: { status: true, utcDate: true } });
        return matches.map((m) => ({ status: m.status, day: day(m.utcDate) }));
    },
};
