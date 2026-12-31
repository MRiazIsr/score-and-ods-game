import { type ChannelLeagueGame, type ChannelPostKind, Prisma } from "@prisma/client";
import { countedMatches } from "@/app/server/modules/leagues/table";
import { byStart, findByWire, matchesOf } from "@/app/server/modules/matches";
import type { MatchView } from "@/app/server/services/matchView";
import { prisma } from "../client";
import type { Channel } from "./channelLeagueRepository";
import { lockPlayer } from "./privateLeagueRepository";

type League = Pick<Channel, "id" | "tournaments">;
type Key = Pick<MatchView, "tournament" | "id">;

const keyOf = ({ tournament, id }: Key) => `${tournament} ${id}`;
const rowKeys = (leagueId: string, matches: Key[]) => matches.map(({ tournament, id }) => ({ leagueId, tournament, gameId: id }));

/** The rows of the league for these matches, by keyOf. */
async function rowsOf(leagueId: string, matches: Key[]): Promise<Map<string, ChannelLeagueGame>> {
    const codes = [...new Set(matches.map((m) => m.tournament))];
    const rows = await prisma.channelLeagueGame.findMany({
        where: { leagueId, OR: codes.map((tournament) => ({ tournament, gameId: { in: matches.filter((m) => m.tournament === tournament).map((m) => m.id) } })) },
    });
    return new Map(rows.map((row) => [`${row.tournament} ${row.gameId}`, row]));
}

/** Of each tournament the matches that `ids` gives, in order of start. */
async function matchesIn({ tournaments }: League, userId: string | null, now: Date, ids: (code: Key["tournament"]) => Promise<number[]>): Promise<MatchView[]> {
    const lists = await Promise.all(tournaments.map(async (code) => {
        const found = await ids(code);
        return found.length ? matchesOf(code).find(code, { ids: found }, userId, now) : [];
    }));
    return lists.flat().sort(byStart);
}

/** One message of a league. */
export interface PostKey { kind: ChannelPostKind; day: string; part: number }

export const channelPostRepository = {
    /** Matches up to `until` that the league can still post, by start time. */
    async openMatches(league: League & Pick<Channel, "mode">, now: Date, until: Date): Promise<{ match: MatchView; selectedAt: Date | null }[]> {
        const lists = await Promise.all(league.tournaments.map((code) => matchesOf(code).find(code, { since: now, until }, null, now)));
        const open = lists.flat().filter((m) => m.open).sort(byStart);
        const rows = await rowsOf(league.id, open);
        return open
            .map((match) => ({ match, row: rows.get(keyOf(match)) }))
            .filter(({ row }) => !row?.day && (league.mode === "ALL" || row?.selectedAt))
            .map(({ match, row }) => ({ match, selectedAt: row?.selectedAt ?? null }));
    },

    /** For the ticks: these matches, without those that can no longer be posted. */
    async withTicks(leagueId: string, matches: MatchView[]): Promise<{ match: MatchView; posted: boolean; ticked: boolean }[]> {
        const rows = await rowsOf(leagueId, matches);
        return matches
            .map((match) => ({ match, posted: !!rows.get(keyOf(match))?.day, ticked: !!rows.get(keyOf(match))?.selectedAt }))
            .filter((m) => m.posted || m.match.open);
    },

    /** Posted matches that are not over or started after `since`, in order of start, with the picks of this player only. `ticked`: also those that are only ticked. */
    async posted(league: League, since: Date, userId: string | null, now: Date, ticked = false): Promise<MatchView[]> {
        return matchesIn(league, userId, now, async (code) => {
            const { matches, startsAt } = matchesOf(code).sql(code, { all: true });
            // As text with its zone, see claimMatches.
            const rows = await prisma.$queryRaw<{ id: number }[]>`
                SELECT n.id FROM channel_league_games g JOIN ${matches} ON n.id = g.game_id
                WHERE g.league_id = ${league.id}::uuid AND g.tournament = ${code} AND (${ticked} OR g.day IS NOT NULL)
                    AND (n.status::text NOT IN ('FINISHED', 'CANCELED', 'POSTPONED') OR ${startsAt} >= ${since.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
            return rows.map((r) => r.id);
        });
    },

    /** The posted ones among these. `ids`: see wireId. */
    async postedAmong({ id, tournaments }: League, ids: number[], now: Date): Promise<MatchView[]> {
        const found = await findByWire(tournaments, ids, null, now);
        const rows = await rowsOf(id, found);
        return found.filter((m) => rows.get(keyOf(m))?.day);
    },

    /** For a league without Telegram: those among these that count, see countedMatches. */
    async chosenAmong(id: string, chosenFrom: Date | null, matches: MatchView[]): Promise<MatchView[]> {
        if (!chosenFrom) return matches;
        const rows = await rowsOf(id, matches);
        return matches.filter((m) => new Date(m.startsAt) < chosenFrom || rows.has(keyOf(m)));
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

    /** The matches in the posts of a day, with their starts as they were posted. */
    async postedOn(league: League, day: string, now: Date): Promise<{ match: MatchView; postedStart: Date }[]> {
        const rows = await prisma.channelLeagueGame.findMany({ where: { leagueId: league.id, day: new Date(day) } });
        const starts = new Map(rows.map((r) => [`${r.tournament} ${r.gameId}`, r.postedStart!]));
        const found = await matchesIn(league, null, now, async (code) => rows.filter((r) => r.tournament === code).map((r) => r.gameId));
        return found.map((match) => ({ match, postedStart: starts.get(keyOf(match))! }));
    },

    /** Whether a finished match of the day has a prediction without points. In SQL: there can be thousands of them. */
    async hasUnscored({ id, tournaments }: League, day: string): Promise<boolean> {
        const sources = countedMatches(id, { channel: true, chosenFrom: null }, tournaments.map((tournament) => ({ tournament, all: true })), day);
        const [{ unscored }] = await prisma.$queryRaw<{ unscored: boolean }[]>`
            SELECT EXISTS (${Prisma.join(sources.map((s) => Prisma.sql`
                SELECT 1 FROM ${s.matches} JOIN ${s.predictions} ON ${s.on}
                WHERE n.status = 'FINISHED' AND pr.points_awarded IS NULL AND ${s.where}`), " UNION ALL ")}) AS unscored`;
        return unscored;
    },

    /**
     * Takes the matches for one post of the day: the first one, or with `more` also a further one. Returns the matches it got.
     * "already": the day has a post, and this one is not needed or its matches are taken. "nothing": no matches, no post.
     */
    async claimMatches({ id: leagueId, ownerId }: Pick<Channel, "id" | "ownerId">, day: string, matches: MatchView[], more: boolean):
        Promise<{ part: number; matches: MatchView[] } | "already" | "nothing"> {
        return prisma.$transaction(async (tx) => {
            // One claim at a time. The ticks change under the same lock.
            await lockPlayer(tx, ownerId);
            const post = { leagueId, kind: "GAMES" as const, day: new Date(day) };
            const last = (await tx.channelPost.aggregate({ where: post, _max: { part: true } }))._max.part;
            if (last !== null && !more) return "already";
            // In one statement: a tick can appear or vanish after the matches were read, and another day can take a match.
            // As text with its zone: the driver sends a date in raw SQL without one, and the zone of the session would apply.
            const rows = matches.map((m) => Prisma.sql`(${leagueId}::uuid, ${m.tournament}, ${m.id}, ${day}::date, ${m.startsAt}::timestamptz AT TIME ZONE 'UTC')`);
            const taken = await tx.$queryRaw<Key[]>`
                INSERT INTO channel_league_games AS g (league_id, tournament, game_id, day, posted_start)
                VALUES ${Prisma.join(rows)}
                ON CONFLICT (league_id, tournament, game_id) DO UPDATE SET day = EXCLUDED.day, posted_start = EXCLUDED.posted_start
                WHERE g.day IS NULL
                RETURNING g.tournament, g.game_id AS id`;
            if (!taken.length) return last === null ? "nothing" : "already";
            const part = last === null ? 0 : last + 1;
            await tx.channelPost.create({ data: { ...post, part } });
            const keys = new Set(taken.map(keyOf));
            return { part, matches: matches.filter((m) => keys.has(keyOf(m))) };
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

    /** Undoes a claim, so that it can be tried again. `matches`: those it took; other parts of the day keep theirs. Ticks stay. */
    async release(leagueId: string, { kind, day, part }: PostKey, matches: MatchView[]): Promise<void> {
        const where = { OR: rowKeys(leagueId, matches) };
        await prisma.$transaction([
            prisma.channelPost.deleteMany({ where: { leagueId, kind, day: new Date(day), part } }),
            prisma.channelLeagueGame.deleteMany({ where: { ...where, selectedAt: null } }),
            prisma.channelLeagueGame.updateMany({ where, data: { day: null, postedStart: null } }),
        ]);
    },
};
