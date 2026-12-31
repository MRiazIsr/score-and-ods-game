import { Prisma } from "@prisma/client";
import { prisma } from "@/app/server/db/client";
import { matchesOf, type MatchPart } from "@/app/server/modules/matches";
import type { ScoringRules } from "@/app/server/modules/scoring";
import { leagueDay, weekOf } from "@/app/server/services/leaguePrizes";
import type { TablePeriod } from "@/app/server/services/tableCache";
import type { TournamentCode } from "./tournaments";

// The only calculation of a league's table: for the site, the widget, the channel and the prizes.

export interface TableRow {
    userId: string;
    place: number;
    name: string;
    points: number;
    exact: number;
    difference: number;
    outcome: number;
    /** Came through the widget. */
    widget: boolean;
    /** Not from Telegram. */
    site: boolean;
    /** By the owner of a channel league. Such a player has no place: 0. */
    hidden: boolean;
}

/** `channel`: Telegram is on, only the matches posted in the channel count. */
export interface LeagueScope { tournaments: TournamentCode[]; channel: boolean }
/** `chosenFrom`: without Telegram, see PrivateLeague. */
export interface TableLeague extends LeagueScope { rules: ScoringRules; chosenFrom: Date | null }

/** What one tournament gives to a table. */
export type LeaguePart = { tournament: TournamentCode } & MatchPart;

/** Those who came through the widget of the league. */
const widgetPlayers = (leagueId: string) => Prisma.sql`
    SELECT u.id AS user_id, u.widget_name || ' @' || u.username AS name, false AS hidden, u.created_at AS joined_at, true AS site
    FROM users u
    WHERE u.widget_league_id = ${leagueId}::uuid AND NOT u.is_banned AND NOT u.is_deleted
        AND NOT EXISTS (SELECT 1 FROM league_bans b WHERE b.league_id = u.widget_league_id AND b.user_id = u.id)`;

/** Those from Telegram. They stay when it is switched off. */
const telegramPlayers = (leagueId: string) => Prisma.sql`
    SELECT p.user_id, p.name, p.hidden, p.joined_at, false AS site
    FROM channel_league_players p
    JOIN users u ON u.id = p.user_id AND NOT u.is_banned AND NOT u.is_deleted
    WHERE p.league_id = ${leagueId}::uuid`;
/** For the members "m": those who are not among them. */
const onSiteOnly = Prisma.sql`NOT EXISTS (SELECT 1 FROM channel_league_players p WHERE p.league_id = m.league_id AND p.user_id = m.user_id)`;

/**
 * Everybody who plays in a channel league: those from Telegram, the members of the site who predicted a posted match, and those of the widget. An account that is both is there once.
 * A name of the site loses its leading "@": in Telegram it would point to a stranger.
 */
export const channelPlayers = (leagueId: string, tournaments: TournamentCode[]) => Prisma.sql`(
    ${telegramPlayers(leagueId)}
    UNION ALL
    SELECT m.user_id, COALESCE(NULLIF(ltrim(u.tag, '@ '), ''), u.username), false, m.joined_at, true
    FROM private_league_members m
    JOIN users u ON u.id = m.user_id AND NOT u.is_banned AND NOT u.is_deleted
    WHERE m.league_id = ${leagueId}::uuid
        AND ${onSiteOnly}
        AND EXISTS (${Prisma.join(tournaments.map((code) => {
            const { matches, predictions, on } = matchesOf(code).sql(code, { all: true });
            return Prisma.sql`
                SELECT 1 FROM channel_league_games g JOIN ${matches} ON n.id = g.game_id JOIN ${predictions} ON ${on}
                WHERE g.league_id = m.league_id AND g.tournament = ${code} AND g.day IS NOT NULL AND pr.user_id = m.user_id`;
        }), " UNION ALL ")})
    UNION ALL ${widgetPlayers(leagueId)}
)`;

/** Everybody in the league, with the names of its table. */
export const leaguePlayers = (leagueId: string, { channel, tournaments }: LeagueScope) => channel
    ? channelPlayers(leagueId, tournaments)
    : Prisma.sql`(
        SELECT m.user_id, COALESCE(NULLIF(u.tag, ''), '@' || u.username) AS name, false AS hidden, m.joined_at, true AS site
        FROM private_league_members m
        JOIN users u ON u.id = m.user_id AND NOT u.is_banned AND NOT u.is_deleted
        WHERE m.league_id = ${leagueId}::uuid AND ${onSiteOnly}
        UNION ALL ${telegramPlayers(leagueId)}
        UNION ALL ${widgetPlayers(leagueId)})`;

/** The matches that count, one source for each part. `postedOn`: only those in the channel's post of this day. */
export const countedMatches = (leagueId: string, { channel, chosenFrom }: Pick<TableLeague, "channel" | "chosenFrom">, parts: LeaguePart[], postedOn?: string) => parts.map((part) => {
    const source = matchesOf(part.tournament).sql(part.tournament, part);
    if (!channel && !chosenFrom) return source;
    const chosen = (day: Prisma.Sql) =>
        Prisma.sql`EXISTS (SELECT 1 FROM channel_league_games g WHERE g.league_id = ${leagueId}::uuid AND g.tournament = ${part.tournament} AND g.game_id = n.id AND ${day})`;
    const counts = channel ? chosen(postedOn ? Prisma.sql`g.day = ${postedOn}::date` : Prisma.sql`g.day IS NOT NULL`)
        // Ticked, or posted while Telegram was on: the players have predicted it. As text with its zone, see claimMatches.
        : Prisma.sql`(${source.startsAt} < ${chosenFrom!.toISOString()}::timestamptz AT TIME ZONE 'UTC' OR ${chosen(Prisma.sql`true`)})`;
    return { ...source, where: Prisma.sql`${source.where} AND ${counts}` };
});

/** The predictions that count in these parts, of anybody, with their points by the rules of the league. */
export const countedPredictions = (leagueId: string, league: TableLeague, parts: LeaguePart[], postedOn?: string) => Prisma.join(countedMatches(leagueId, league, parts, postedOn).map((s) => Prisma.sql`
    SELECT pr.user_id, ${league.rules.sql} AS points, pr.points_rule
    FROM ${s.matches} JOIN ${s.predictions} ON ${s.on}
    WHERE n.status::text NOT IN ('CANCELED', 'POSTPONED') AND ${s.where}`), " UNION ALL ");

/** Of the predictions "s". */
export const standing = Prisma.sql`
    COALESCE(SUM(s.points), 0)::int AS points,
    COUNT(*) FILTER (WHERE s.points_rule = 'exact')::int AS exact,
    COUNT(*) FILTER (WHERE s.points_rule = 'goalDiff')::int AS difference,
    COUNT(*) FILTER (WHERE s.points_rule = 'outcome')::int AS outcome`;
/** Players "p" equal in everything stand in the order they joined, because prizes go by the places. */
export const bestFirst = Prisma.sql`points DESC, exact DESC, difference DESC, outcome DESC, p.joined_at, p.user_id`;

export const leagueTables = {
    /**
     * What the period means now for each tournament: each has its own week. One without a season, or without matches this week, is left out.
     * `only`: one tournament instead of all.
     */
    async parts(league: LeagueScope, period: TablePeriod, now: Date, only?: TournamentCode): Promise<LeaguePart[]> {
        const parts = await Promise.all(league.tournaments.filter((code) => !only || code === only).map(async (tournament): Promise<LeaguePart | null> => {
            if (period === "all") return { tournament, all: true };
            const current = await matchesOf(tournament).currentSeason(tournament);
            if (period === "season") return current && { tournament, season: current.season };
            const week = weekOf(leagueDay(now, [tournament]));
            const { matches, where } = matchesOf(tournament).sql(tournament, week);
            const [{ any }] = await prisma.$queryRaw<{ any: boolean }[]>`SELECT EXISTS (SELECT 1 FROM ${matches} WHERE ${where}) AS any`;
            return any ? { tournament, ...week } : null;
        }));
        return parts.filter((part) => part !== null);
    },

    /**
     * Everybody in the league, best first, also without a prediction.
     * `postedOn`: only the matches in the channel's post of this day. `withHidden`: also the hidden players, among the others by their points.
     */
    async table(leagueId: string, league: TableLeague, parts: LeaguePart[], { postedOn, withHidden = false }: { postedOn?: string; withHidden?: boolean } = {}): Promise<TableRow[]> {
        const counted = parts.length
            ? countedPredictions(leagueId, league, parts, postedOn)
            : Prisma.sql`SELECT NULL::uuid AS user_id, NULL::int AS points, NULL::text AS points_rule WHERE false`;
        const rows = await prisma.$queryRaw<Omit<TableRow, "place">[]>`
            SELECT p.user_id AS "userId", p.name, p.hidden, p.site, u.widget_league_id IS NOT NULL AS widget, ${standing}
            FROM ${leaguePlayers(leagueId, league)} p
            JOIN users u ON u.id = p.user_id
            LEFT JOIN (${counted}) s ON s.user_id = p.user_id
            WHERE ${withHidden} OR NOT p.hidden
            GROUP BY p.user_id, p.name, p.hidden, p.site, p.joined_at, u.id
            ORDER BY ${bestFirst}`;
        let place = 0;
        return rows.map((row) => ({ ...row, place: row.hidden ? 0 : ++place }));
    },
};
