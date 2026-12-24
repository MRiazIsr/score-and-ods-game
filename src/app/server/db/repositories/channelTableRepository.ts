import { ChannelPostKind, Prisma } from "@prisma/client";
import { prisma } from "../client";
import { lockPlayer } from "./privateLeagueRepository";

export interface TableRow { userId: string; place: number; name: string; points: number; exact: number; difference: number; outcome: number; /** Of a league that is not of a channel: came through the widget. */ widget?: boolean }
export interface AdminPlayer { userId: string; name: string; hidden: boolean; site: boolean; place: number | null; points: number }
export type TablePart = { all: true } | { season: number } | { season: number; week: number } | { day: string };

const partFilter = (part: TablePart) => {
    if ("all" in part) return Prisma.sql`true`;
    if ("day" in part) return Prisma.sql`g.day = ${part.day}::date`;
    if ("week" in part) return Prisma.sql`n.season = ${part.season} AND n.week = ${part.week}`;
    return Prisma.sql`n.season = ${part.season}`;
};

/** Those who came through the widget of the league. */
export const widgetPlayers = (leagueId: string) => Prisma.sql`
    SELECT u.id AS user_id, u.widget_name || ' @' || u.username AS name, false AS hidden, u.created_at AS joined_at, true AS site
    FROM users u
    WHERE u.widget_league_id = ${leagueId}::uuid AND NOT u.is_banned AND NOT u.is_deleted
        AND NOT EXISTS (SELECT 1 FROM league_bans b WHERE b.league_id = u.widget_league_id AND b.user_id = u.id)`;

/**
 * Everybody who plays: those from Telegram, the members of the site who predicted a posted game, and those of the widget. An account that is both is there once.
 * A name of the site loses its leading "@": in Telegram it would point to a stranger.
 */
export const channelPlayers = (leagueId: string) => Prisma.sql`(
    SELECT p.user_id, p.name, p.hidden, p.joined_at, false AS site
    FROM channel_league_players p
    JOIN users u ON u.id = p.user_id AND NOT u.is_banned AND NOT u.is_deleted
    WHERE p.league_id = ${leagueId}::uuid
    UNION ALL
    SELECT m.user_id, COALESCE(NULLIF(ltrim(u.tag, '@ '), ''), u.username), false, m.joined_at, true
    FROM private_league_members m
    JOIN users u ON u.id = m.user_id AND NOT u.is_banned AND NOT u.is_deleted
    WHERE m.league_id = ${leagueId}::uuid
        AND NOT EXISTS (SELECT 1 FROM channel_league_players p WHERE p.league_id = m.league_id AND p.user_id = m.user_id)
        AND EXISTS (
            SELECT 1 FROM channel_league_games g
            JOIN nhl_predictions pr ON pr.game_id = g.game_id AND pr.user_id = m.user_id
            WHERE g.league_id = m.league_id AND g.day IS NOT NULL
        )
    UNION ALL ${widgetPlayers(leagueId)}
)`;

/** Every player with points and place. The hidden ones are counted apart, so they take no place in the table. */
const ranked = (leagueId: string, part: TablePart) => Prisma.sql`
    SELECT p.user_id AS "userId", p.name, p.hidden, p.site,
        COALESCE(SUM(s.points_awarded), 0)::int AS points,
        COUNT(*) FILTER (WHERE s.points_rule = 'exact')::int AS exact,
        COUNT(*) FILTER (WHERE s.points_rule = 'goalDiff')::int AS difference,
        COUNT(*) FILTER (WHERE s.points_rule = 'outcome')::int AS outcome,
        ROW_NUMBER() OVER (PARTITION BY p.hidden ORDER BY
            COALESCE(SUM(s.points_awarded), 0) DESC,
            COUNT(*) FILTER (WHERE s.points_rule = 'exact') DESC,
            COUNT(*) FILTER (WHERE s.points_rule = 'goalDiff') DESC,
            COUNT(*) FILTER (WHERE s.points_rule = 'outcome') DESC,
            p.joined_at, p.user_id)::int AS place
    FROM ${channelPlayers(leagueId)} p
    LEFT JOIN (
        SELECT pr.user_id, pr.points_awarded, pr.points_rule
        FROM channel_league_games g
        JOIN nhl_games n ON n.id = g.game_id
        JOIN nhl_predictions pr ON pr.game_id = g.game_id
        WHERE g.league_id = ${leagueId}::uuid AND g.day IS NOT NULL AND ${partFilter(part)}
    ) s ON s.user_id = p.user_id
    GROUP BY p.user_id, p.name, p.hidden, p.site, p.joined_at`;

export const channelTableRepository = {
    /** Adds the player, or refreshes the name. Never un-hides, and does nothing for a player who was banned meanwhile. */
    async join(leagueId: string, userId: string, name: string): Promise<void> {
        await prisma.$transaction(async (tx) => {
            await lockPlayer(tx, userId); // the ban takes it too
            if (await tx.leagueBan.count({ where: { leagueId, userId } })) return;
            await tx.channelLeaguePlayer.upsert({
                where: { leagueId_userId: { leagueId, userId } },
                create: { leagueId, userId, name },
                update: { name },
            });
        });
    },

    /** Writes only when the name differs. */
    async rename(leagueId: string, userId: string, name: string): Promise<void> {
        await prisma.channelLeaguePlayer.updateMany({ where: { leagueId, userId, name: { not: name } }, data: { name } });
    },

    async isPlayer(leagueId: string, userId: string): Promise<boolean> {
        return (await prisma.channelLeaguePlayer.count({ where: { leagueId, userId } })) === 1;
    },

    async setHidden(leagueId: string, ownerId: string, userId: string, hidden: boolean): Promise<boolean> {
        const { count } = await prisma.channelLeaguePlayer.updateMany({
            where: { leagueId, userId, league: { ownerId } },
            data: { hidden },
        });
        return count === 1;
    },

    async playerCount(leagueId: string): Promise<number> {
        const [{ count }] = await prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM ${channelPlayers(leagueId)} p WHERE NOT p.hidden`;
        return count;
    },

    /** Best first: all of it, or the first `limit` rows. */
    async table(leagueId: string, part: TablePart, limit?: number): Promise<TableRow[]> {
        return prisma.$queryRaw`
            WITH ranked AS (${ranked(leagueId, part)})
            SELECT "userId", place, name, points, exact, difference, outcome FROM ranked
            WHERE NOT hidden
            ORDER BY place
            LIMIT ${limit ?? null}::int`;
    },

    /**
     * Those the admin may want to hide. `first`: the hidden ones, who have no place, then the top of the season's table.
     * `newest`: the newest of the others.
     */
    async playersForAdmin(leagueId: string, season: number, limit: number):
        Promise<{ first: AdminPlayer[]; newest: Pick<AdminPlayer, "userId" | "name" | "hidden" | "site">[] }> {
        const first = await prisma.$queryRaw<AdminPlayer[]>`
            WITH ranked AS (${ranked(leagueId, { season })})
            SELECT "userId", name, hidden, site, CASE WHEN NOT hidden THEN place END AS place, points FROM ranked
            WHERE hidden OR place <= ${limit}
            ORDER BY hidden DESC, ranked.place`;
        const newest = await prisma.$queryRaw<Pick<AdminPlayer, "userId" | "name" | "hidden" | "site">[]>`
            SELECT p.user_id AS "userId", p.name, p.hidden, p.site FROM ${channelPlayers(leagueId)} p
            WHERE NOT p.hidden AND p.user_id <> ALL(${first.map((p) => p.userId)}::uuid[])
            ORDER BY p.joined_at DESC, p.user_id
            LIMIT ${limit}`;
        return { first, newest };
    },

    /** Newest first. Predictions counts those of the league's players. */
    async posts(leagueId: string, limit: number):
        Promise<{ kind: ChannelPostKind; day: string; sentAt: Date | null; predictions: number }[]> {
        // The enum lists GAMES before RESULTS, so DESC puts the results first.
        return prisma.$queryRaw`
            WITH players AS ${channelPlayers(leagueId)}
            SELECT c.kind::text AS kind, to_char(c.day, 'YYYY-MM-DD') AS day, c.sent_at AS "sentAt", (
                SELECT COUNT(*)::int
                FROM channel_league_games g
                JOIN nhl_predictions pr ON pr.game_id = g.game_id
                JOIN players p ON p.user_id = pr.user_id
                WHERE g.league_id = c.league_id AND g.day = c.day
            ) AS predictions
            FROM channel_posts c
            WHERE c.league_id = ${leagueId}::uuid
            ORDER BY c.day DESC, c.kind DESC, c.part DESC
            LIMIT ${limit}`;
    },
};
