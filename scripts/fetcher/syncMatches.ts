import type { AxiosInstance } from "axios";
import { MatchStatus, Prisma } from "@prisma/client";
import { UNFOLD_HEADERS } from "./apiClient";
import type { ApiMatch, ApiMatchesResponse } from "./types";
import { teamRepository } from "@/app/server/db/repositories/teamRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";

export function normalizeStatus(s: string): MatchStatus {
    const upper = s.toUpperCase();
    if (upper === "CANCELLED") return MatchStatus.CANCELED;
    if (upper === "LIVE" || upper === "EXTRA_TIME" || upper === "PENALTY_SHOOTOUT") {
        return MatchStatus.IN_PLAY;
    }
    // Result set by the league (e.g. a 3:0 forfeit): it is final, so it is scored like any other.
    if (upper === "AWARDED") return MatchStatus.FINISHED;
    if ((Object.values(MatchStatus) as string[]).includes(upper)) {
        return upper as MatchStatus;
    }
    return MatchStatus.SCHEDULED;
}

/**
 * Pulls all matches for the competition+season from the API,
 * upserts teams (defensive — in case new teams appear),
 * upserts matches,
 * and reconciles points on any FINISHED matches against their regulation-time score (scoring new predictions and re-scoring on score/rules drift).
 */
export async function syncMatches(
    api: AxiosInstance,
    competitionId: number,
    seasonId: string,
    seasonYear: number,
): Promise<void> {
    const { data } = await api.get<ApiMatchesResponse>(
        `/competitions/${competitionId}/matches`,
        // Not the default season: on the day it changes, that one can still be the old one.
        { headers: UNFOLD_HEADERS, params: { season: seasonYear } },
    );

    if (data.matches.length === 0) {
        console.log(`[syncMatches ${competitionId}] no matches`);
        return;
    }

    // Defensive team upsert — API can surface a team that isn't in /teams yet.
    const uniqueTeams = new Map<number, ApiMatch["homeTeam"]>();
    for (const m of data.matches) {
        uniqueTeams.set(m.homeTeam.id, m.homeTeam);
        uniqueTeams.set(m.awayTeam.id, m.awayTeam);
    }
    await teamRepository.upsertBatch(
        [...uniqueTeams.values()].map((t) => ({
            id: t.id,
            name: t.name,
            shortName: t.shortName ?? null,
            tla: t.tla ?? null,
            crestUrl: t.crest ?? null,
        })),
    );

    // Upsert matches — skip malformed entries defensively.
    const validMatches = data.matches.filter(
        (m) =>
            typeof m.id === "number" &&
            typeof m.homeTeam?.id === "number" &&
            typeof m.awayTeam?.id === "number",
    );
    await matchRepository.upsertBatch(
        validMatches.map((m) => ({
            id: m.id,
            competitionId,
            seasonId,
            matchday: m.matchday,
            stage: m.stage,
            homeTeamId: m.homeTeam.id,
            awayTeamId: m.awayTeam.id,
            utcDate: new Date(m.utcDate),
            status: normalizeStatus(m.status),
            homeScoreFt: m.score.fullTime.home ?? null,
            awayScoreFt: m.score.fullTime.away ?? null,
            homeScoreHt: m.score.halfTime.home ?? null,
            awayScoreHt: m.score.halfTime.away ?? null,
            homeScoreReg: m.score.regularTime?.home ?? m.score.fullTime.home ?? null,
            awayScoreReg: m.score.regularTime?.away ?? m.score.fullTime.away ?? null,
            homeScorePen: m.score.penalties?.home ?? null,
            awayScorePen: m.score.penalties?.away ?? null,
            duration: m.score.duration ?? null,
            rawData: m as unknown as Prisma.InputJsonValue,
        })),
    );

    console.log(`[syncMatches ${competitionId}] upserted ${data.matches.length} matches`);

    // (Re)score FINISHED matches against regulation time (90'+stoppage), never ET/penalties.
    const finished = data.matches.filter(
        (m) =>
            normalizeStatus(m.status) === "FINISHED" &&
            (m.score.regularTime?.home ?? m.score.fullTime.home) !== null &&
            (m.score.regularTime?.away ?? m.score.fullTime.away) !== null,
    );
    // The whole season stays FINISHED forever, so almost every reconcile is a no-op.
    // One query up front narrows the loop to the matches that really have work.
    const needsScoring = await predictionRepository.findMatchIdsNeedingScoring(
        finished.map((m) => ({
            matchId: m.id,
            regHome: (m.score.regularTime?.home ?? m.score.fullTime.home)!,
            regAway: (m.score.regularTime?.away ?? m.score.fullTime.away)!,
        })),
    );

    let totalScored = 0;
    let totalRescored = 0;
    for (const m of finished) {
        if (!needsScoring.has(m.id)) continue;
        const regHome = (m.score.regularTime?.home ?? m.score.fullTime.home)!;
        const regAway = (m.score.regularTime?.away ?? m.score.fullTime.away)!;
        const { scored, rescored } = await predictionRepository.reconcilePointsForFinishedMatch(
            m.id,
            regHome,
            regAway,
        );
        totalScored += scored;
        totalRescored += rescored;
        if (scored > 0 || rescored > 0) {
            const ft = `${m.score.fullTime.home}:${m.score.fullTime.away}`;
            console.log(
                `[score ${m.id}] reg=${regHome}:${regAway} (${m.score.duration}, ft=${ft}) · scored ${scored}, rescored ${rescored}`,
            );
        }
    }
    if (totalScored > 0 || totalRescored > 0) {
        console.log(
            `[syncMatches ${competitionId}] scored ${totalScored}, rescored ${totalRescored} predictions`,
        );
    }

    // Keep competition's current_matchday fresh from API signal.
    const firstWithMd = data.matches.find((m) => m.season?.currentMatchday != null);
    if (firstWithMd?.season?.currentMatchday != null) {
        const existing = await competitionRepository.findById(competitionId);
        if (existing && existing.currentMatchday !== firstWithMd.season.currentMatchday) {
            await competitionRepository.setActiveSeason(
                competitionId,
                seasonId,
                firstWithMd.season.currentMatchday,
            );
        }
    }
}
