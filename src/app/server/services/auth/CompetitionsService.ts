import type { Match, ScoreBoardData, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { toApiCompetition, toApiMatch } from "@/app/server/services/mappers";
import { currentIsoWeek } from "@/app/server/services/isoWeek";
import { scoreboardEntries } from "@/app/server/services/scoreboardEntries";

export interface TeamFormResult {
    matchId: number;
    utcDate: string;
    opponent: string;
    isHome: boolean;
    result: "W" | "D" | "L";
    scored: number;
    conceded: number;
    /** SO is an NHL shootout. */
    decidedBy: "P" | "OT" | "SO" | null;
}

export class CompetitionsService {
    async saveMatchScore(
        competitionId: number,
        matchId: number,
        score: { home: number; away: number },
        userId: string,
    ): Promise<boolean> {
        const match = await matchRepository.findById(matchId);
        if (!match) {
            throw new Error(`Match ${matchId} not found`);
        }
        // Business rule: cannot change prediction after kickoff.
        if (match.utcDate <= new Date()) {
            throw new Error("Match has already started");
        }
        if (match.competitionId !== competitionId) {
            throw new Error("Match does not belong to the given competition");
        }

        await predictionRepository.upsert(userId, matchId, score.home, score.away);
        return true;
    }

    async getScoreBoardData(
        competitionId: number,
        period: ScoreBoardPeriod,
        /** Only these players, e.g. the members of a private league. */
        userIds?: string[],
    ): Promise<ScoreBoardData> {
        const comp = await competitionRepository.findByIdWithActiveSeason(competitionId);
        if (!comp || !comp.activeSeason) {
            return { competitionId, competitionName: "", entries: [] };
        }

        const week = currentIsoWeek();
        const [rows, users] = await Promise.all([
            predictionRepository.findScoreboardRows(competitionId, {
                seasonId: period === "all" ? undefined : comp.activeSeason.id,
                kickoff: period === "week" ? { gte: week.start, lt: week.end } : undefined,
                userIds,
            }),
            userRepository.findAllForLeaderboard(userIds),
        ]);

        return {
            competitionId,
            competitionName: comp.name,
            entries: scoreboardEntries(rows, users),
        };
    }

    async getRecentMatchResults(
        teamId: number,
        competitionIds: number[],
        limit = 5,
    ): Promise<TeamFormResult[]> {
        const matches = await matchRepository.findRecentByTeam(teamId, competitionIds, limit);
        const out: TeamFormResult[] = [];
        for (const m of matches) {
            const home = m.homeScoreFt;
            const away = m.awayScoreFt;
            if (home === null || away === null) continue;

            const isHome = m.homeTeamId === teamId;
            const scored = isHome ? home : away;
            const conceded = isHome ? away : home;
            const result: "W" | "D" | "L" =
                scored > conceded ? "W" : scored < conceded ? "L" : "D";

            out.push({
                matchId: m.id,
                utcDate: m.utcDate.toISOString(),
                opponent: isHome ? m.awayTeam.name : m.homeTeam.name,
                isHome,
                result,
                scored,
                conceded,
                decidedBy: m.duration === "PENALTY_SHOOTOUT" ? "P" : m.duration === "EXTRA_TIME" ? "OT" : null,
            });
        }
        return out;
    }

    async getRecentMatchResultsBatch(
        teamIds: number[],
        competitionIds: number[],
        limit = 5,
    ): Promise<Record<number, TeamFormResult[]>> {
        const dbResults = await matchRepository.findRecentByTeams(
            teamIds,
            competitionIds,
            limit,
        );
        const out: Record<number, TeamFormResult[]> = {};
        for (const teamId of teamIds) {
            const matches = dbResults.get(teamId) ?? [];
            const list: TeamFormResult[] = [];
            for (const m of matches) {
                const home = m.homeScoreFt;
                const away = m.awayScoreFt;
                if (home === null || away === null) continue;

                const isHome = m.homeTeamId === teamId;
                const scored = isHome ? home : away;
                const conceded = isHome ? away : home;
                const result: "W" | "D" | "L" =
                    scored > conceded ? "W" : scored < conceded ? "L" : "D";

                list.push({
                    matchId: m.id,
                    utcDate: m.utcDate.toISOString(),
                    opponent: isHome ? m.awayTeam.name : m.homeTeam.name,
                    isHome,
                    result,
                    scored,
                    conceded,
                    decidedBy: m.duration === "PENALTY_SHOOTOUT" ? "P" : m.duration === "EXTRA_TIME" ? "OT" : null,
                });
            }
            out[teamId] = list;
        }
        return out;
    }

    async findMatchById(
        matchId: number,
        competitionIds: number[],
    ): Promise<{ match: Match; season: number } | null> {
        const m = await matchRepository.findById(matchId);
        if (!m) return null;
        if (!competitionIds.includes(m.competitionId)) return null;

        const comp = await competitionRepository.findByIdWithActiveSeason(m.competitionId);
        if (!comp || !comp.activeSeason) return null;

        const apiComp = toApiCompetition(comp, []);
        const apiMatch = toApiMatch(m, apiComp, comp.activeSeason);
        return { match: apiMatch, season: comp.activeSeason.year };
    }
}
