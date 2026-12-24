import { Prisma, type MatchStatus, type PrizePeriodKind } from "@prisma/client";
import { TOURNAMENTS, tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { Prize, Standing } from "@/app/server/services/leaguePrizes";
import { prisma } from "../client";
import { channelPlayers } from "./channelTableRepository";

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
export interface Ranked extends Standing { userId: string; name: string }

const day = (date: Date) => date.toISOString().slice(0, 10);

const columns = (data: Partial<PeriodData>) => ({
    ...data,
    from: data.from === undefined ? undefined : new Date(data.from),
    to: data.to === undefined || data.to === null ? data.to : new Date(data.to),
    prizes: data.prizes as Prisma.InputJsonValue | undefined,
});

/** The predictions that count in this part, of anybody. */
function predictions(leagueId: string, league: PrizeLeague, part: PrizePart) {
    const codes = "tournament" in part ? [part.tournament] : league.tournaments;
    const sources: Prisma.Sql[] = [];
    if (codes.includes("NHL")) {
        const when = "season" in part
            ? Prisma.sql`n.season = ${Number(part.season)}`
            : Prisma.sql`n.game_date BETWEEN ${part.from}::date AND ${part.to}::date`;
        // A channel league counts only the games posted in the channel.
        const posted = league.channel
            ? Prisma.sql`AND EXISTS (SELECT 1 FROM channel_league_games g WHERE g.league_id = ${leagueId}::uuid AND g.game_id = n.id AND g.day IS NOT NULL)`
            : Prisma.empty;
        sources.push(Prisma.sql`
            SELECT pr.user_id, pr.points_awarded, pr.points_rule
            FROM nhl_predictions pr JOIN nhl_games n ON n.id = pr.game_id
            WHERE n.status::text NOT IN ('CANCELED', 'POSTPONED') AND ${when} ${posted}`);
    }
    const competitions = codes.flatMap((code) => TOURNAMENTS[code].competitionId ?? []);
    if (competitions.length) {
        const when = "season" in part
            ? Prisma.sql`m.season_id = ${part.season}::uuid`
            : Prisma.sql`m.utc_date >= ${part.from}::date AND m.utc_date < ${part.to}::date + 1`;
        sources.push(Prisma.sql`
            SELECT pr.user_id, pr.points_awarded, pr.points_rule
            FROM user_predictions pr JOIN matches m ON m.id = pr.match_id
            WHERE m.status::text NOT IN ('CANCELED', 'POSTPONED') AND m.competition_id IN (${Prisma.join(competitions)}) AND ${when}`);
    }
    return Prisma.join(sources, " UNION ALL ");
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
     * False when the league is not the owner's.
     */
    async change(leagueId: string, ownerId: string, decide: (periods: Period[]) => PeriodChange): Promise<boolean> {
        return prisma.$transaction(async (tx) => {
            const own = await tx.$queryRaw<unknown[]>`
                SELECT 1 FROM "private_leagues" WHERE "id" = ${leagueId}::uuid AND "owner_id" = ${ownerId}::uuid FOR UPDATE`;
            if (!own.length) return false;
            const { create = [], update = [], remove = [] } = decide(await this.periods(leagueId, tx));
            for (const data of create) await tx.prizePeriod.create({ data: { ...(columns(data) as Prisma.PrizePeriodUncheckedCreateInput), leagueId } });
            for (const { id, data } of update) await tx.prizePeriod.update({ where: { id, leagueId }, data: columns(data) });
            if (remove.length) await tx.prizePeriod.deleteMany({ where: { id: { in: remove }, leagueId } });
            return true;
        });
    },

    async setNote(leagueId: string, ownerId: string, note: string | null): Promise<boolean> {
        return (await prisma.privateLeague.updateMany({ where: { id: leagueId, ownerId }, data: { prizeNote: note } })).count === 1;
    },

    /**
     * Those who take part in this part, best first: the order of the league's table, and players equal in everything by the date of joining.
     * Hidden, banned and deleted players are not among them.
     */
    async ranking(leagueId: string, league: PrizeLeague, part: PrizePart): Promise<Ranked[]> {
        // The names of the tables: a channel league has none with a leading "@" from the site.
        const players = league.channel
            ? Prisma.sql`(SELECT c.user_id, c.name, c.joined_at FROM ${channelPlayers(leagueId)} c WHERE NOT c.hidden)`
            : Prisma.sql`(
                SELECT m.user_id, COALESCE(NULLIF(u.tag, ''), '@' || u.username) AS name, m.joined_at
                FROM private_league_members m
                JOIN users u ON u.id = m.user_id AND NOT u.is_banned AND NOT u.is_deleted
                WHERE m.league_id = ${leagueId}::uuid)`;
        return prisma.$queryRaw`
            SELECT p.user_id AS "userId", p.name,
                COALESCE(SUM(s.points_awarded), 0)::int AS points,
                COUNT(*) FILTER (WHERE s.points_rule = 'exact')::int AS exact,
                COUNT(*) FILTER (WHERE s.points_rule = 'goalDiff')::int AS difference,
                COUNT(*) FILTER (WHERE s.points_rule = 'outcome')::int AS outcome
            FROM ${players} p
            JOIN (${predictions(leagueId, league, part)}) s ON s.user_id = p.user_id
            GROUP BY p.user_id, p.name, p.joined_at
            ORDER BY points DESC, exact DESC, difference DESC, outcome DESC, p.joined_at, p.user_id`;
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
