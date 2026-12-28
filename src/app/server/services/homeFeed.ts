import { feedRepository } from "@/app/server/db/repositories/feedRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { feedKey, type FeedKind, type FeedPrefs } from "@/app/server/modules/feed/types";
import { TOURNAMENT_CODES, TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { footballMatch, hockeyMatch, type MatchView } from "@/app/server/services/matchView";
import { withForm } from "@/app/server/services/teamForm";

/** Taken of each shown tournament, so that NHL with its 50 games a week does not push football out, and of the favourite teams together. */
const LIMITS: Record<FeedKind, { tournament: number; favorites: number }> = {
    live: { tournament: 5, favorites: 10 },
    upcoming: { tournament: 5, favorites: 10 },
    settled: { tournament: 2, favorites: 5 },
};

export interface HomeFeed extends Record<FeedKind, MatchView[]> {
    prefs: FeedPrefs;
}

/** All lists in one, by time and each match once. Of the favourites only the first `limit` are taken. */
export function mergeFeed(tournaments: MatchView[][], favorites: MatchView[], limit: number, newestFirst = false): MatchView[] {
    const byTime = (a: MatchView, b: MatchView) => (newestFirst ? -1 : 1) * a.startsAt.localeCompare(b.startsAt);
    const all = [...tournaments.flat(), ...[...favorites].sort(byTime).slice(0, limit)];
    return [...new Map(all.map((item) => [feedKey(item), item])).values()].sort(byTime);
}

/** Matches of the tournaments the player has not hidden, and of the favourite teams whatever they play in. */
export async function getHomeFeed(userId: string, now: Date = new Date()): Promise<HomeFeed> {
    const prefs = await feedRepository.getPrefs(userId);
    const { football, hockey } = prefs.teams;

    const footballMatches = async (kind: FeedKind, scope: Parameters<typeof matchRepository.findForFeed>[2], limit: number) =>
        (await matchRepository.findForFeed(kind, userId, scope, limit, now)).flatMap((m) => footballMatch(m, now) ?? []);
    const hockeyMatches = async (kind: FeedKind, limit: number, teamIds?: number[]) =>
        (await nhlRepository.findForFeed(kind, userId, limit, teamIds, now)).map((g) => hockeyMatch(g, now));
    const list = async (kind: FeedKind) => {
        const { tournament, favorites } = LIMITS[kind];
        const [tournaments, teams] = await Promise.all([
            Promise.all(
                TOURNAMENT_CODES.filter((code) => !prefs.hidden.includes(code)).map((code) => {
                    const { competitionId } = TOURNAMENTS[code];
                    return competitionId === null ? hockeyMatches(kind, tournament) : footballMatches(kind, { competitionId }, tournament);
                }),
            ),
            Promise.all([
                football.length ? footballMatches(kind, { teamIds: football }, favorites) : [],
                hockey.length ? hockeyMatches(kind, favorites, hockey) : [],
            ]),
        ]);
        return mergeFeed(tournaments, teams.flat(), favorites, kind === "settled");
    };

    const [live, upcoming, settled] = await Promise.all([list("live"), list("upcoming"), list("settled")]);
    const filled = await withForm([...live, ...upcoming, ...settled]);
    return {
        live: filled.slice(0, live.length),
        upcoming: filled.slice(live.length, live.length + upcoming.length),
        settled: filled.slice(live.length + upcoming.length),
        prefs,
    };
}
