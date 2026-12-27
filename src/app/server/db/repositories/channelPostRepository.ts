import { type ChannelLeague, type ChannelLeagueGame, type ChannelPostKind, type NhlGame, type NhlTeam, Prisma } from "@prisma/client";
import { prisma } from "../client";
import { isNhlGameOpen } from "./nhlRepository";
import { lockPlayer } from "./privateLeagueRepository";

export type GameWithTeams = NhlGame & { homeTeam: NhlTeam; awayTeam: NhlTeam };

/** `channels`: the row of this league, if there is one. */
type OpenGame = GameWithTeams & { channels: Pick<ChannelLeagueGame, "selectedAt">[] };
type PostedGame = ChannelLeagueGame & { game: GameWithTeams };

/** One message of a league. */
export interface PostKey { kind: ChannelPostKind; day: string; part: number }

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
            distinct: ["day"],
            orderBy: { day: "asc" },
            select: { day: true },
        });
        return posts.map((p) => p.day.toISOString().slice(0, 10));
    },

    async postedGames(leagueId: string, day: string): Promise<PostedGame[]> {
        return prisma.channelLeagueGame.findMany({
            where: { leagueId, day: new Date(day) },
            include: { game: { include: withTeams } },
        });
    },

    /** Whether a finished game of the day has a prediction without points. In SQL: there can be thousands of them. */
    async hasUnscored(leagueId: string, day: string): Promise<boolean> {
        const [{ unscored }] = await prisma.$queryRaw<{ unscored: boolean }[]>`
            SELECT EXISTS (
                SELECT 1
                FROM channel_league_games g
                JOIN nhl_games n ON n.id = g.game_id AND n.status = 'FINISHED'
                JOIN nhl_predictions p ON p.game_id = g.game_id AND p.points_awarded IS NULL
                WHERE g.league_id = ${leagueId}::uuid AND g.day = ${day}::date
            ) AS unscored`;
        return unscored;
    },

    /**
     * Takes the games for one post of the day: the first one, or with `more` also a further one. Returns the games it got.
     * "already": the day has a post, and this one is not needed or its games are taken. "nothing": no games, no post.
     */
    async claimGames({ id: leagueId, ownerId }: ChannelLeague, day: string, games: GameWithTeams[], more: boolean):
        Promise<{ part: number; games: GameWithTeams[] } | "already" | "nothing"> {
        return prisma.$transaction(async (tx) => {
            // One claim at a time. The ticks change under the same lock.
            await lockPlayer(tx, ownerId);
            const post = { leagueId, kind: "GAMES" as const, day: new Date(day) };
            const last = (await tx.channelPost.aggregate({ where: post, _max: { part: true } }))._max.part;
            if (last !== null && !more) return "already";
            // In one statement: a tick can appear or vanish after the games were read, and another day can take a game.
            // As text with its zone: the driver sends a date in raw SQL without one, and the zone of the session would apply.
            const rows = games.map((g) => Prisma.sql`(${leagueId}::uuid, ${g.id}, ${day}::date, ${g.startsAt.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);
            const taken = await tx.$queryRaw<{ gameId: number }[]>`
                INSERT INTO channel_league_games AS g (league_id, game_id, day, posted_start)
                VALUES ${Prisma.join(rows)}
                ON CONFLICT (league_id, game_id) DO UPDATE SET day = EXCLUDED.day, posted_start = EXCLUDED.posted_start
                WHERE g.day IS NULL
                RETURNING g.game_id AS "gameId"`;
            if (!taken.length) return last === null ? "nothing" : "already";
            const part = last === null ? 0 : last + 1;
            await tx.channelPost.create({ data: { ...post, part } });
            const ids = new Set(taken.map((t) => t.gameId));
            return { part, games: games.filter((g) => ids.has(g.id)) };
        });
    },

    /** False: the day already has its results. */
    async claimResults(leagueId: string, day: string): Promise<boolean> {
        const { count } = await prisma.channelPost.createMany({ data: { leagueId, kind: "RESULTS", day: new Date(day) }, skipDuplicates: true });
        return count === 1;
    },

    async markSent(leagueId: string, { kind, day, part }: PostKey, messageId: number, sentAt: Date): Promise<void> {
        // updateMany: the league may have been deleted meanwhile.
        await prisma.channelPost.updateMany({ where: { leagueId, kind, day: new Date(day), part }, data: { messageId, sentAt } });
    },

    /** Undoes a claim, so that it can be tried again. `gameIds`: the games it took; other parts of the day keep theirs. Ticks stay. */
    async release(leagueId: string, { kind, day, part }: PostKey, gameIds: number[]): Promise<void> {
        const where = { leagueId, gameId: { in: gameIds } };
        await prisma.$transaction([
            prisma.channelPost.deleteMany({ where: { leagueId, kind, day: new Date(day), part } }),
            prisma.channelLeagueGame.deleteMany({ where: { ...where, selectedAt: null } }),
            prisma.channelLeagueGame.updateMany({ where, data: { day: null, postedStart: null } }),
        ]);
    },
};
