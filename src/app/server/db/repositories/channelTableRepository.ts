import { type ChannelPostKind, Prisma } from "@prisma/client";
import { channelPlayers, leaguePlayers, type LeagueScope, leagueTables, type TableLeague } from "@/app/server/modules/leagues/table";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { matchesOf } from "@/app/server/modules/matches";
import { prisma } from "../client";
import { lockPlayer } from "./privateLeagueRepository";

export interface AdminPlayer { userId: string; name: string; hidden: boolean; site: boolean; place: number | null; points: number }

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

    async playerCount(leagueId: string, league: LeagueScope): Promise<number> {
        const [{ count }] = await prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM ${leaguePlayers(leagueId, league)} p WHERE NOT p.hidden`;
        return count;
    },

    /**
     * Those the admin may want to hide. `first`: the hidden ones, who have no place, then the top of the season's table.
     * `newest`: the newest of the others.
     */
    async playersForAdmin(leagueId: string, league: TableLeague, now: Date, limit: number):
        Promise<{ first: AdminPlayer[]; newest: Pick<AdminPlayer, "userId" | "name" | "hidden" | "site">[] }> {
        const all = await leagueTables.table(leagueId, league, await leagueTables.parts(league, "season", now), { withHidden: true });
        const first = [...all.filter((p) => p.hidden), ...all.filter((p) => !p.hidden).slice(0, limit)]
            .map(({ userId, name, hidden, site, place, points }): AdminPlayer => ({ userId, name, hidden, site, place: hidden ? null : place, points }));
        const newest = await prisma.$queryRaw<Pick<AdminPlayer, "userId" | "name" | "hidden" | "site">[]>`
            SELECT p.user_id AS "userId", p.name, p.hidden, p.site FROM ${leaguePlayers(leagueId, league)} p
            WHERE NOT p.hidden AND p.user_id <> ALL(${first.map((p) => p.userId)}::uuid[])
            ORDER BY p.joined_at DESC, p.user_id
            LIMIT ${limit}`;
        return { first, newest };
    },

    /** Newest first. Predictions counts those of the league's players. */
    async posts(leagueId: string, tournaments: TournamentCode[], limit: number):
        Promise<{ kind: ChannelPostKind; day: string; sentAt: Date | null; predictions: number }[]> {
        // The enum lists GAMES before RESULTS, so DESC puts the results first.
        return prisma.$queryRaw`
            WITH players AS ${channelPlayers(leagueId, tournaments)}
            SELECT c.kind::text AS kind, to_char(c.day, 'YYYY-MM-DD') AS day, c.sent_at AS "sentAt", (
                SELECT COUNT(*)::int
                FROM (${Prisma.join(tournaments.map((code) => {
                    const { matches, predictions, on } = matchesOf(code).sql(code, { all: true });
                    return Prisma.sql`
                        SELECT pr.user_id FROM channel_league_games g JOIN ${matches} ON n.id = g.game_id JOIN ${predictions} ON ${on}
                        WHERE g.league_id = c.league_id AND g.tournament = ${code} AND g.day = c.day`;
                }), " UNION ALL ")}) made
                JOIN players p ON p.user_id = made.user_id
            ) AS predictions
            FROM channel_posts c
            WHERE c.league_id = ${leagueId}::uuid
            ORDER BY c.day DESC, c.kind DESC, c.part DESC
            LIMIT ${limit}`;
    },
};
