import { getTranslations } from "next-intl/server";
import { pageTitle } from "@/app/lib/pageTitle";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { requireUser } from "@/app/lib/auth/requireUser";
import { getFriendLeagues, getPublicLeagues } from "@/app/server/services/friendLeagues";
import { toNhlGameView } from "@/app/server/services/nhlGames";
import { nhlToday, pickWeek } from "@/app/server/services/nhlWeek";
import LeaguesClient, { type LeagueSummary } from "./leaguesClient";

// Per-user dynamic route: getSession() reads cookies, so this never renders statically.

const NEXT_FIXTURES_LIMIT = 4;

/**
 * The blank-team-name guard below runs in JS, after the DB has already applied its
 * limit — so fetch a small surplus and let the guard drop from it. Taking exactly
 * NEXT_FIXTURES_LIMIT rows would render a short list whenever one of them is filtered.
 */
const NEXT_FIXTURES_FETCH = NEXT_FIXTURES_LIMIT + 2;

async function buildLeagueSummary(cid: number, userId: string): Promise<LeagueSummary | null> {
    const comp = await competitionRepository.findByIdWithActiveSeason(cid);
    if (!comp) return null;

    const league = {
        href: `/competition/${cid}`,
        name: comp.name,
        label: comp.code || comp.type,
        emblem: comp.emblemUrl ?? "",
        cup: comp.type === "CUP",
        weekly: false,
        round: comp.currentMatchday || null,
    };
    if (!comp.activeSeason) return { ...league, rounds: 0, fixturesCount: 0, userPoints: 0, nextFixtures: [] };

    const seasonId = comp.activeSeason.id;
    const [matchdays, fixturesCount, scheduledDb, preds] = await Promise.all([
        matchRepository.getMatchdaysForCompetitionSeason(cid, seasonId),
        matchRepository.countByCompetitionSeason(cid, seasonId),
        matchRepository.findUpcomingByCompetitionSeason(cid, seasonId, NEXT_FIXTURES_FETCH),
        predictionRepository.findByUserAndCompetition(userId, cid, seasonId),
    ]);

    let userPoints = 0;
    const predMap = new Map<number, { home: number; away: number }>();

    for (const p of preds) {
        predMap.set(p.matchId, { home: p.homeScore, away: p.awayScore });
        if (p.match.status === "FINISHED" && p.pointsAwarded != null) {
            userPoints += p.pointsAwarded;
        }
    }

    const nextFixtures = scheduledDb
        .filter((m) => !!m.homeTeam?.name && !!m.awayTeam?.name)
        .slice(0, NEXT_FIXTURES_LIMIT)
        .map((m) => ({
            href: `/match/${m.id}`,
            startsAt: m.utcDate.toISOString(),
            home: m.homeTeam.name,
            away: m.awayTeam.name,
            pick: predMap.get(m.id) ?? null,
        }));

    return { ...league, rounds: matchdays.length, fixturesCount, userPoints, nextFixtures };
}

/** Null until the NHL schedule is loaded. */
async function buildNhlSummary(userId: string): Promise<LeagueSummary | null> {
    const season = await nhlRepository.currentSeason();
    if (season === null) return null;

    const [t, weeks, fixturesCount, userPoints, upcoming] = await Promise.all([
        getTranslations("nhl"),
        nhlRepository.weeks(season),
        nhlRepository.countGames(season),
        nhlRepository.points(userId, { season }),
        nhlRepository.findForFeed("upcoming", userId, NEXT_FIXTURES_LIMIT),
    ]);
    return {
        href: "/nhl",
        name: TOURNAMENTS.NHL.name,
        label: t("label"),
        emblem: TOURNAMENTS.NHL.emblem,
        cup: false,
        weekly: true,
        round: pickWeek(weeks, nhlToday())?.week ?? null,
        rounds: weeks.length,
        fixturesCount,
        userPoints,
        nextFixtures: upcoming.map((game) => {
            const { id, startsAt, home, away, pick } = toNhlGameView(game);
            return { href: `/nhl/game/${id}`, startsAt, home: home.name, away: away.name, pick };
        }),
    };
}

export const generateMetadata = pageTitle("nav.leagues");

export default async function LeaguesPage() {
    const session = await requireUser();

    const userId = session.user.userId;

    const [summaries, friendLeagues, publicLeagues] = await Promise.all([
        Promise.all([...CompetitionsEntity.competitionsIdArray.map((cid) => buildLeagueSummary(cid, userId)), buildNhlSummary(userId)]),
        getFriendLeagues(userId),
        getPublicLeagues(userId),
    ]);
    const leagues = summaries.filter((l): l is LeagueSummary => l !== null);

    return <LeaguesClient leagues={leagues} friendLeagues={friendLeagues} publicLeagues={publicLeagues} />;
}
