import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { matchPreviewMetadata } from "@/app/server/services/matchShare";
import { CompetitionsService, type TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import { CrowdService, type CrowdBucket } from "@/app/server/services/auth/CrowdService";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { toApiCompetition, toApiMatch } from "@/app/server/services/mappers";
import type { Match } from "@/app/server/modules/competitions/types";
import type { FeedPrefs } from "@/app/server/modules/feed/types";
import { feedRepository } from "@/app/server/db/repositories/feedRepository";
import { requireUser } from "@/app/lib/auth/requireUser";
import { logError } from "@/app/lib/errors";
import MatchDetailClient from "./matchDetailClient";

// Per-user dynamic route: getSession() reads cookies(), so this page must never be statically cached.

function h2hInSeason(matches: Match[], homeId: number, awayId: number): Match[] {
    return matches
        .filter(
            (m) =>
                m.status === "FINISHED" &&
                m.score.fullTime.home !== null &&
                m.score.fullTime.away !== null &&
                ((m.homeTeam.id === homeId && m.awayTeam.id === awayId) ||
                    (m.homeTeam.id === awayId && m.awayTeam.id === homeId)),
        )
        .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
        .slice(0, 3);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const preview = await matchPreviewMetadata(Number((await params).id));
    return { ...preview, title: preview.openGraph?.title ?? undefined };
}

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const matchId = Number(id);
    if (Number.isNaN(matchId)) notFound();

    const { userId } = (await requireUser()).user;

    const competitionsService = new CompetitionsService();
    const found = await competitionsService.findMatchById(matchId, CompetitionsEntity.competitionsIdArray);
    if (!found) notFound();

    const { match, season } = found;

    try {
        const existing = await predictionRepository.findByUserAndMatch(userId, matchId);
        if (existing) {
            match.predictedScore = {
                home: existing.homeScore,
                away: existing.awayScore,
                isPredicted: true,
            };
        }
    } catch (e) {
        logError("match/[id].page.loadPrediction", e, { userId, matchId });
    }

    const comp = await competitionRepository.findByIdWithActiveSeason(match.competition.id);
    const allMatchesPromise: Promise<Match[]> = (async () => {
        if (!comp || !comp.activeSeason) return [];
        const rawMatches = await matchRepository.findByCompetitionSeason(match.competition.id, comp.activeSeason.id);
        const apiComp = toApiCompetition(comp, []);
        return rawMatches.map((m) => toApiMatch(m, apiComp, comp.activeSeason!));
    })();

    const crowdService = new CrowdService();

    const [homeForm, awayForm, crowd, allMatchesInCompetition, prefs]: [
        TeamFormResult[],
        TeamFormResult[],
        CrowdBucket[],
        Match[],
        FeedPrefs,
    ] = await Promise.all([
        competitionsService.getRecentMatchResults(
            match.homeTeam.id,
            CompetitionsEntity.competitionsIdArray,
            5,
        ),
        competitionsService.getRecentMatchResults(
            match.awayTeam.id,
            CompetitionsEntity.competitionsIdArray,
            5,
        ),
        crowdService.getCrowdPicks(match.id, match.competition.id, season, match.matchday),
        allMatchesPromise,
        feedRepository.getPrefs(userId),
    ]);

    const h2h = h2hInSeason(allMatchesInCompetition, match.homeTeam.id, match.awayTeam.id);

    return (
        <MatchDetailClient
            sport="football"
            match={match}
            season={season}
            homeForm={homeForm}
            awayForm={awayForm}
            crowd={crowd}
            h2h={h2h}
            prefs={prefs}
        />
    );
}
