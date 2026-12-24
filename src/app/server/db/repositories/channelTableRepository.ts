import { ChannelPostKind, Prisma } from "@prisma/client";
import { prisma } from "../client";

export interface TableRow { userId: string; place: number; name: string; points: number; exact: number }
export interface AdminPlayer { userId: string; name: string; hidden: boolean; place: number | null; points: number }
export type TablePart = { season: number } | { season: number; week: number } | { day: string };

const partFilter = (part: TablePart) => {
    if ("day" in part) return Prisma.sql`g.day = ${part.day}::date`;
    if ("week" in part) return Prisma.sql`n.season = ${part.season} AND n.week = ${part.week}`;
    return Prisma.sql`n.season = ${part.season}`;
};

/** Every player with points and place. The hidden ones are counted apart, so they take no place in the table. */
const ranked = (leagueId: string, part: TablePart) => Prisma.sql`
    SELECT p.user_id AS "userId", p.name, p.hidden,
        COALESCE(SUM(s.points_awarded), 0)::int AS points,
        COUNT(*) FILTER (WHERE s.points_rule = 'exact')::int AS exact,
        ROW_NUMBER() OVER (PARTITION BY p.hidden ORDER BY
            COALESCE(SUM(s.points_awarded), 0) DESC,
            COUNT(*) FILTER (WHERE s.points_rule = 'exact') DESC,
            COUNT(*) FILTER (WHERE s.points_rule = 'goalDiff') DESC,
            COUNT(*) FILTER (WHERE s.points_rule = 'outcome') DESC,
            p.joined_at, p.user_id)::int AS place
    FROM channel_league_players p
    JOIN users u ON u.id = p.user_id AND NOT u.is_banned AND NOT u.is_deleted
    LEFT JOIN (
        SELECT pr.user_id, pr.points_awarded, pr.points_rule
        FROM channel_league_games g
        JOIN nhl_games n ON n.id = g.game_id
        JOIN nhl_predictions pr ON pr.game_id = g.game_id
        WHERE g.league_id = ${leagueId}::uuid AND g.day IS NOT NULL AND ${partFilter(part)}
    ) s ON s.user_id = p.user_id
    WHERE p.league_id = ${leagueId}::uuid
    GROUP BY p.league_id, p.user_id`;

export const channelTableRepository = {
    /** Adds the player, or refreshes the name. Never un-hides. */
    async join(leagueId: string, userId: string, name: string): Promise<void> {
        await prisma.channelLeaguePlayer.upsert({
            where: { leagueId_userId: { leagueId, userId } },
            create: { leagueId, userId, name },
            update: { name },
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
        return prisma.channelLeaguePlayer.count({
            where: { leagueId, hidden: false, user: { isBanned: false, isDeleted: false } },
        });
    },

    /** Best first: all of it, or the first `limit` rows. */
    async table(leagueId: string, part: TablePart, limit?: number): Promise<TableRow[]> {
        return prisma.$queryRaw`
            WITH ranked AS (${ranked(leagueId, part)})
            SELECT "userId", place, name, points, exact FROM ranked
            WHERE NOT hidden
            ORDER BY place
            LIMIT ${limit ?? null}::int`;
    },

    /**
     * Those the admin may want to hide. `first`: the hidden ones, who have no place, then the top of the season's table.
     * `newest`: the newest of the others.
     */
    async playersForAdmin(leagueId: string, season: number, limit: number):
        Promise<{ first: AdminPlayer[]; newest: Pick<AdminPlayer, "userId" | "name" | "hidden">[] }> {
        const first = await prisma.$queryRaw<AdminPlayer[]>`
            WITH ranked AS (${ranked(leagueId, { season })})
            SELECT "userId", name, hidden, CASE WHEN NOT hidden THEN place END AS place, points FROM ranked
            WHERE hidden OR place <= ${limit}
            ORDER BY hidden DESC, ranked.place`;
        const newest = await prisma.channelLeaguePlayer.findMany({
            where: { leagueId, hidden: false, user: { isBanned: false, isDeleted: false }, userId: { notIn: first.map((p) => p.userId) } },
            orderBy: [{ joinedAt: "desc" }, { userId: "asc" }],
            take: limit,
            select: { userId: true, name: true, hidden: true },
        });
        return { first, newest };
    },

    /** Newest first. Predictions counts those of the league's players. */
    async posts(leagueId: string, limit: number):
        Promise<{ kind: ChannelPostKind; day: string; sentAt: Date | null; predictions: number }[]> {
        // The enum lists GAMES before RESULTS, so DESC puts the results first.
        return prisma.$queryRaw`
            SELECT c.kind::text AS kind, to_char(c.day, 'YYYY-MM-DD') AS day, c.sent_at AS "sentAt", (
                SELECT COUNT(*)::int
                FROM channel_league_games g
                JOIN nhl_predictions pr ON pr.game_id = g.game_id
                JOIN channel_league_players p ON p.league_id = g.league_id AND p.user_id = pr.user_id
                WHERE g.league_id = c.league_id AND g.day = c.day
            ) AS predictions
            FROM channel_posts c
            WHERE c.league_id = ${leagueId}::uuid
            ORDER BY c.day DESC, c.kind DESC, c.part DESC
            LIMIT ${limit}`;
    },
};
