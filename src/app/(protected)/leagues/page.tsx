import { pageTitle } from "@/app/lib/pageTitle";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { toApiCompetition, toApiMatch } from "@/app/server/services/mappers";
import { requireUser } from "@/app/lib/auth/requireUser";
import { getFriendLeagues } from "@/app/server/services/friendLeagues";
import { telegramConfig } from "@/app/server/telegram/config";
import LeaguesClient, { type LeagueSummary } from "./leaguesClient";
import type { Match } from "@/app/server/modules/competitions/types";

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

    if (!comp.activeSeason) {
        return {
            competition: toApiCompetition(comp, []),
            fixturesCount: 0,
            userPoints: 0,
            nextFixtures: [],
            season: 0,
        };
    }

    const seasonId = comp.activeSeason.id;
    const [matchdays, fixturesCount, scheduledDb, preds] = await Promise.all([
        matchRepository.getMatchdaysForCompetitionSeason(cid, seasonId),
        matchRepository.countByCompetitionSeason(cid, seasonId),
        matchRepository.findUpcomingByCompetitionSeason(cid, seasonId, NEXT_FIXTURES_FETCH),
        predictionRepository.findByUserAndCompetition(userId, cid, seasonId),
    ]);
    const apiComp = toApiCompetition(comp, matchdays);

    let userPoints = 0;
    const predMap = new Map<number, { home: number; away: number }>();

    for (const p of preds) {
        predMap.set(p.matchId, { home: p.homeScore, away: p.awayScore });
        if (p.match.status === "FINISHED" && p.pointsAwarded != null) {
            userPoints += p.pointsAwarded;
        }
    }

    const nextFixtures: Match[] = scheduledDb
        .filter((m) => !!m.homeTeam?.name && !!m.awayTeam?.name)
        .slice(0, NEXT_FIXTURES_LIMIT)
        .map((m) => {
            const pick = predMap.get(m.id);
            return toApiMatch(
                m,
                apiComp,
                comp.activeSeason!,
                pick ? { home: pick.home, away: pick.away, isPredicted: true } : undefined,
            );
        });

    return {
        competition: apiComp,
        fixturesCount,
        userPoints,
        nextFixtures,
        season: comp.activeSeason.year,
    };
}

export const generateMetadata = pageTitle("nav.leagues");

export default async function LeaguesPage() {
    const session = await requireUser();

    const userId = session.user.userId;

    const [summaries, friendLeagues] = await Promise.all([
        Promise.all(CompetitionsEntity.competitionsIdArray.map((cid) => buildLeagueSummary(cid, userId))),
        getFriendLeagues(userId),
    ]);
    const leagues = summaries.filter((l): l is LeagueSummary => l !== null);

    return <LeaguesClient leagues={leagues} friendLeagues={friendLeagues} channels={telegramConfig() !== null} />;
}
