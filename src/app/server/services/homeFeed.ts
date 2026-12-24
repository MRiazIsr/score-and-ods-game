import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { feedRepository } from "@/app/server/db/repositories/feedRepository";
import { matchRepository, type MatchWithPick } from "@/app/server/db/repositories/matchRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import { feedKey, type FeedItem, type FeedKind, type FeedPrefs } from "@/app/server/modules/feed/types";
import { TOURNAMENT_CODES, TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { CompetitionsService, type TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { toApiCompetition, toApiMatch } from "@/app/server/services/mappers";
import { toNhlGameView } from "@/app/server/services/nhlGames";

/** Taken of each shown tournament, so that NHL with its 50 games a week does not push football out, and of the favourite teams together. */
const LIMITS: Record<FeedKind, { tournament: number; favorites: number }> = {
    live: { tournament: 5, favorites: 10 },
    upcoming: { tournament: 5, favorites: 10 },
    settled: { tournament: 2, favorites: 5 },
};

export interface HomeFeed extends Record<FeedKind, FeedItem[]> {
    /** Last results of the football teams. */
    formByTeam: Record<number, TeamFormResult[]>;
    prefs: FeedPrefs;
}

/** All lists in one, by time and each match once. Of the favourites only the first `limit` are taken. */
export function mergeFeed(tournaments: FeedItem[][], favorites: FeedItem[], limit: number, newestFirst = false): FeedItem[] {
    const byTime = (a: FeedItem, b: FeedItem) => (newestFirst ? -1 : 1) * a.startsAt.localeCompare(b.startsAt);
    const all = [...tournaments.flat(), ...[...favorites].sort(byTime).slice(0, limit)];
    return [...new Map(all.map((item) => [feedKey(item), item])).values()].sort(byTime);
}

type Competition = NonNullable<Awaited<ReturnType<typeof competitionRepository.findByIdWithActiveSeason>>>;

function footballItem(m: MatchWithPick, competitions: Map<number, Competition>): FeedItem[] {
    const competition = competitions.get(m.competitionId);
    if (!competition?.activeSeason) return [];
    const [pick] = m.predictions;
    const match = toApiMatch(
        m,
        toApiCompetition(competition, []),
        competition.activeSeason,
        pick && { home: pick.homeScore, away: pick.awayScore, isPredicted: true },
    );
    return [{ sport: "football", startsAt: match.utcDate, match }];
}

/** Matches of the tournaments the player has not hidden, and of the favourite teams whatever they play in. */
export async function getHomeFeed(userId: string, now: Date = new Date()): Promise<HomeFeed> {
    const [prefs, found] = await Promise.all([
        feedRepository.getPrefs(userId),
        Promise.all(CompetitionsEntity.competitionsIdArray.map((id) => competitionRepository.findByIdWithActiveSeason(id))),
    ]);
    const competitions = new Map(found.filter((c) => c !== null).map((c) => [c.id, c]));
    const { football, hockey } = prefs.teams;

    const footballItems = async (kind: FeedKind, scope: Parameters<typeof matchRepository.findForFeed>[2], limit: number) =>
        (await matchRepository.findForFeed(kind, userId, scope, limit, now)).flatMap((m) => footballItem(m, competitions));
    const hockeyItems = async (kind: FeedKind, limit: number, teamIds?: number[]) =>
        (await nhlRepository.findForFeed(kind, userId, limit, teamIds, now)).map(
            (g): FeedItem => ({ sport: "hockey", startsAt: g.startsAt.toISOString(), game: toNhlGameView(g, now) }),
        );
    const list = async (kind: FeedKind) => {
        const { tournament, favorites } = LIMITS[kind];
        const [tournaments, teams] = await Promise.all([
            Promise.all(
                TOURNAMENT_CODES.filter((code) => !prefs.hidden.includes(code)).map((code) => {
                    const { competitionId } = TOURNAMENTS[code];
                    return competitionId === null ? hockeyItems(kind, tournament) : footballItems(kind, { competitionId }, tournament);
                }),
            ),
            Promise.all([
                football.length ? footballItems(kind, { teamIds: football }, favorites) : [],
                hockey.length ? hockeyItems(kind, favorites, hockey) : [],
            ]),
        ]);
        return mergeFeed(tournaments, teams.flat(), favorites, kind === "settled");
    };

    const [live, upcoming, settled] = await Promise.all([list("live"), list("upcoming"), list("settled")]);
    const teamIds = [...live, ...upcoming, ...settled].flatMap((i) => (i.sport === "football" ? [i.match.homeTeam.id, i.match.awayTeam.id] : []));
    const formByTeam = await new CompetitionsService().getRecentMatchResultsBatch([...new Set(teamIds)], CompetitionsEntity.competitionsIdArray);
    return { live, upcoming, settled, formByTeam, prefs };
}
