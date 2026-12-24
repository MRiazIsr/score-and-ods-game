import { type ChannelLeague, type ChannelLeagueGame, type ChannelPostKind, type NhlGame, type NhlPrediction, type NhlTeam, Prisma } from "@prisma/client";
import { prisma } from "../client";
import { lockPlayer } from "./channelLeagueRepository";
import { isNhlGameOpen } from "./nhlRepository";

export type GameWithTeams = NhlGame & { homeTeam: NhlTeam; awayTeam: NhlTeam };

/** `channels`: the row of this league, if there is one. */
type OpenGame = GameWithTeams & { channels: Pick<ChannelLeagueGame, "selectedAt">[] };
/** `predictions`: one that has no points yet, if there is one. */
type PostedGame = ChannelLeagueGame & { game: GameWithTeams & { predictions: NhlPrediction[] } };

const withTeams = { homeTeam: true, awayTeam: true };

export const channelPostRepository = {
    /** Games up to `until` that the league can still post, by start time. */
    async openGames(league: Pick<ChannelLeague, "id" | "mode">, now: Date, until: Date): Promise<OpenGame[]> {
        const found = await prisma.nhlGame.findMany({
            where: {
                startsAt: { gt: now, lte: until },
                channels: league.mode === "ALL"
                    ? { none: { leagueId: league.id, day: { not: null } } }
                    : { some: { leagueId: league.id, day: null, selectedAt: { not: null } } },
            },
            include: { ...withTeams, channels: { where: { leagueId: league.id }, select: { selectedAt: true } } },
            orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        });
        return found.filter((g) => isNhlGameOpen(g, now));
    },

    /** Days from `since` on that have a post of this kind. */
    async days(leagueId: string, kind: ChannelPostKind, since: string): Promise<string[]> {
        const posts = await prisma.channelPost.findMany({
            where: { leagueId, kind, day: { gte: new Date(since) } },
            orderBy: { day: "asc" },
            select: { day: true },
        });
        return posts.map((p) => p.day.toISOString().slice(0, 10));
    },

    async postedGames(leagueId: string, day: string): Promise<PostedGame[]> {
        return prisma.channelLeagueGame.findMany({
            where: { leagueId, day: new Date(day) },
            include: { game: { include: { ...withTeams, predictions: { where: { pointsAwarded: null }, take: 1 } } } },
        });
    },

    /** Takes the day and the games for one post. Returns the games it got; none: nothing is taken. Null: the day has a post. */
    async claimGames({ id: leagueId, ownerId }: ChannelLeague, day: string, games: GameWithTeams[]): Promise<GameWithTeams[] | null> {
        return prisma.$transaction(async (tx) => {
            // The ticks change under the same lock; without it the two can deadlock.
            await lockPlayer(tx, ownerId);
            const post = { leagueId, kind: "GAMES" as const, day: new Date(day) };
            // Waits for a parallel claim of the same day. Skips only on the key of the post.
            if (!(await tx.channelPost.createMany({ data: post, skipDuplicates: true })).count) return null;
            // In one statement: a tick can appear or vanish after the games were read, and another day can take a game.
            // AT TIME ZONE: a date in raw SQL would be written in the zone of the session.
            const rows = games.map((g) => Prisma.sql`(${leagueId}::uuid, ${g.id}, ${day}::date, ${g.startsAt}::timestamptz AT TIME ZONE 'UTC')`);
            const taken = await tx.$queryRaw<{ gameId: number }[]>`
                INSERT INTO channel_league_games AS g (league_id, game_id, day, posted_start)
                VALUES ${Prisma.join(rows)}
                ON CONFLICT (league_id, game_id) DO UPDATE SET day = EXCLUDED.day, posted_start = EXCLUDED.posted_start
                WHERE g.day IS NULL
                RETURNING g.game_id AS "gameId"`;
            if (!taken.length) await tx.channelPost.deleteMany({ where: post });
            const ids = new Set(taken.map((t) => t.gameId));
            return games.filter((g) => ids.has(g.id));
        });
    },

    /** False: the day already has its results. */
    async claimResults(leagueId: string, day: string): Promise<boolean> {
        const { count } = await prisma.channelPost.createMany({ data: { leagueId, kind: "RESULTS", day: new Date(day) }, skipDuplicates: true });
        return count === 1;
    },

    async markSent(leagueId: string, kind: ChannelPostKind, day: string, messageId: number, sentAt: Date): Promise<void> {
        // updateMany: the league may have been deleted meanwhile.
        await prisma.channelPost.updateMany({ where: { leagueId, kind, day: new Date(day) }, data: { messageId, sentAt } });
    },

    /** Undoes a claim, so that the next run tries again. Ticks stay. */
    async release(leagueId: string, kind: ChannelPostKind, day: string): Promise<void> {
        const where = { leagueId, day: new Date(day) };
        await prisma.$transaction([
            prisma.channelPost.deleteMany({ where: { ...where, kind } }),
            ...(kind === "GAMES" ? [
                prisma.channelLeagueGame.deleteMany({ where: { ...where, selectedAt: null } }),
                prisma.channelLeagueGame.updateMany({ where, data: { day: null, postedStart: null } }),
            ] : []),
        ]);
    },
};
