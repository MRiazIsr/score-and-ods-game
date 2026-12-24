import type { Match, MatchStatus, Team, UserPrediction } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type { MatchdayTab } from "@/app/server/modules/competitions/types";
import type { FeedKind } from "@/app/server/modules/feed/types";
import { prisma } from "../client";

const STAGE_ORDER: Record<string, number> = {
    PRELIMINARY_ROUND: 100,
    PRELIMINARY_SEMI_FINALS: 110,
    PRELIMINARY_FINAL: 120,
    PLAYOFFS: 130,
    PLAYOFFS_ROUND_1: 140,
    PLAYOFFS_ROUND_2: 150,
    FIRST_ROUND: 160,
    SECOND_ROUND: 170,
    THIRD_ROUND: 180,
    LEAGUE_STAGE: 190,
    LAST_32: 200,
    LAST_16: 210,
    QUARTER_FINALS: 220,
    SEMI_FINALS: 230,
    THIRD_PLACE: 240,
    FINAL: 250,
};

function stageRank(stage: string): number {
    return STAGE_ORDER[stage] ?? 999;
}

export type MatchUpsertInput = {
    id: number;
    competitionId: number;
    seasonId: string;
    matchday?: number | null;
    stage?: string | null;
    homeTeamId: number;
    awayTeamId: number;
    utcDate: Date;
    status: MatchStatus;
    homeScoreFt?: number | null;
    awayScoreFt?: number | null;
    homeScoreHt?: number | null;
    awayScoreHt?: number | null;
    homeScoreReg?: number | null;
    awayScoreReg?: number | null;
    homeScorePen?: number | null;
    awayScorePen?: number | null;
    duration?: string | null;
    rawData?: Prisma.InputJsonValue | null;
};

const toJsonInput = (v: Prisma.InputJsonValue | null | undefined) =>
    v === null ? Prisma.DbNull : v;

export type MatchWithTeams = Match & { homeTeam: Team; awayTeam: Team };
export type MatchWithPick = MatchWithTeams & { predictions: UserPrediction[] };

const LIVE_STATUSES: MatchStatus[] = ["IN_PLAY", "PAUSED"];
const UPCOMING_STATUSES: MatchStatus[] = ["SCHEDULED", "TIMED"];

export const matchRepository = {
    async findById(id: number): Promise<MatchWithTeams | null> {
        return prisma.match.findUnique({
            where: { id },
            include: { homeTeam: true, awayTeam: true },
        });
    },

    async findByCompetitionMatchday(
        competitionId: number,
        seasonId: string,
        matchday: number,
    ): Promise<MatchWithTeams[]> {
        return prisma.match.findMany({
            where: { competitionId, seasonId, matchday },
            include: { homeTeam: true, awayTeam: true },
            orderBy: { utcDate: "asc" },
        });
    },

    async findByCompetitionStage(
        competitionId: number,
        seasonId: string,
        stage: string,
    ): Promise<MatchWithTeams[]> {
        return prisma.match.findMany({
            where: { competitionId, seasonId, stage, matchday: null },
            include: { homeTeam: true, awayTeam: true },
            orderBy: { utcDate: "asc" },
        });
    },

    async findByCompetitionSeason(
        competitionId: number,
        seasonId: string,
    ): Promise<MatchWithTeams[]> {
        return prisma.match.findMany({
            where: { competitionId, seasonId },
            include: { homeTeam: true, awayTeam: true },
            orderBy: { utcDate: "asc" },
        });
    },

    async countByCompetitionSeason(
        competitionId: number,
        seasonId: string,
    ): Promise<number> {
        // Cheap replacement for loading a whole season just to read its length.
        return prisma.match.count({ where: { competitionId, seasonId } });
    },

    async findUpcomingByCompetitionSeason(
        competitionId: number,
        seasonId: string,
        limit = 4,
    ): Promise<MatchWithTeams[]> {
        return prisma.match.findMany({
            where: {
                competitionId,
                seasonId,
                status: { in: UPCOMING_STATUSES },
                utcDate: { gte: new Date() },
            },
            include: { homeTeam: true, awayTeam: true },
            orderBy: { utcDate: "asc" },
            take: limit,
        });
    },

    /** Matches for the home page, the nearest first, with the prediction of this player only. */
    async findForFeed(
        kind: FeedKind,
        userId: string,
        scope: { competitionId: number } | { teamIds: number[] },
        limit: number,
        now: Date = new Date(),
    ): Promise<MatchWithPick[]> {
        return prisma.match.findMany({
            where: {
                ...("teamIds" in scope
                    ? { OR: [{ homeTeamId: { in: scope.teamIds } }, { awayTeamId: { in: scope.teamIds } }] }
                    : { competitionId: scope.competitionId }),
                status: kind === "settled" ? "FINISHED" : { in: kind === "live" ? LIVE_STATUSES : UPCOMING_STATUSES },
                utcDate: kind === "upcoming" ? { gt: now } : undefined,
            },
            include: { homeTeam: true, awayTeam: true, predictions: { where: { userId } } },
            orderBy: [{ utcDate: kind === "settled" ? "desc" : "asc" }, { id: "asc" }],
            take: limit,
        });
    },

    /** In order of start, with the prediction of this player only. */
    async findWithPick(where: Prisma.MatchWhereInput, userId: string | null, limit?: number): Promise<MatchWithPick[]> {
        return prisma.match.findMany({
            where,
            include: { homeTeam: true, awayTeam: true, predictions: userId ? { where: { userId } } : { take: 0 } },
            orderBy: [{ utcDate: "asc" }, { id: "asc" }],
            take: limit,
        });
    },

    async findRecentByTeam(
        teamId: number,
        competitionIds: number[],
        limit = 5,
    ): Promise<MatchWithTeams[]> {
        return prisma.match.findMany({
            where: {
                status: "FINISHED",
                competitionId: { in: competitionIds },
                OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
            },
            include: { homeTeam: true, awayTeam: true },
            orderBy: { utcDate: "desc" },
            take: limit,
        });
    },

    async upsert(data: MatchUpsertInput): Promise<Match> {
        const now = new Date();
        const { rawData, ...rest } = data;
        const rawDataInput = toJsonInput(rawData);
        return prisma.match.upsert({
            where: { id: data.id },
            create: { ...rest, rawData: rawDataInput, lastSyncedAt: now },
            update: { ...rest, rawData: rawDataInput, lastSyncedAt: now },
        });
    },

    async upsertBatch(matches: MatchUpsertInput[]): Promise<void> {
        if (matches.length === 0) return;
        const now = new Date();
        await prisma.$transaction(
            matches.map((m) => {
                const { rawData, ...rest } = m;
                const rawDataInput = toJsonInput(rawData);
                return prisma.match.upsert({
                    where: { id: m.id },
                    create: { ...rest, rawData: rawDataInput, lastSyncedAt: now },
                    update: { ...rest, rawData: rawDataInput, lastSyncedAt: now },
                });
            }),
        );
    },

    async getMatchdaysForCompetitionSeason(
        competitionId: number,
        seasonId: string,
    ): Promise<number[]> {
        const rows = await prisma.match.findMany({
            where: { competitionId, seasonId, matchday: { not: null } },
            distinct: ["matchday"],
            select: { matchday: true },
            orderBy: { matchday: "asc" },
        });
        return rows
            .map((r) => r.matchday)
            .filter((d): d is number => d != null);
    },

    async getMatchTabsForCompetitionSeason(
        competitionId: number,
        seasonId: string,
    ): Promise<MatchdayTab[]> {
        const rows = await prisma.match.findMany({
            where: { competitionId, seasonId },
            select: { matchday: true, stage: true },
        });

        const matchdays = new Set<number>();
        const stages = new Set<string>();
        for (const r of rows) {
            if (r.matchday != null) {
                matchdays.add(r.matchday);
            } else if (
                r.stage &&
                r.stage !== "GROUP_STAGE" &&
                r.stage !== "REGULAR_SEASON"
            ) {
                stages.add(r.stage);
            }
        }

        const tabs: MatchdayTab[] = [];
        for (const md of [...matchdays].sort((a, b) => a - b)) {
            tabs.push({ kind: "matchday", matchday: md });
        }
        for (const s of [...stages].sort(
            (a, b) => stageRank(a) - stageRank(b) || a.localeCompare(b),
        )) {
            tabs.push({ kind: "stage", stage: s });
        }
        return tabs;
    },

    async findRecentByTeams(
        teamIds: number[],
        competitionIds: number[],
        limitPerTeam = 5,
    ): Promise<Map<number, MatchWithTeams[]>> {
        const result = new Map<number, MatchWithTeams[]>();
        if (teamIds.length === 0) return result;
        for (const id of teamIds) result.set(id, []);
        if (competitionIds.length === 0) return result;

        // Rank each team's finished matches in the database (home and away sides
        // unioned) and keep only the newest `limitPerTeam` per team, so we never
        // pull a whole competition history over the wire just to trim it in JS.
        const ranked = await prisma.$queryRaw<{ teamId: number; matchId: number }[]>`
            SELECT "team_id" AS "teamId", "match_id" AS "matchId"
            FROM (
                SELECT
                    "team_id",
                    "match_id",
                    ROW_NUMBER() OVER (
                        PARTITION BY "team_id"
                        ORDER BY "utc_date" DESC, "match_id" DESC
                    ) AS "rn"
                FROM (
                    SELECT "home_team_id" AS "team_id", "id" AS "match_id", "utc_date"
                    FROM "matches"
                    WHERE "status" = 'FINISHED'
                        AND "competition_id" IN (${Prisma.join(competitionIds)})
                        AND "home_team_id" IN (${Prisma.join(teamIds)})
                    UNION ALL
                    SELECT "away_team_id" AS "team_id", "id" AS "match_id", "utc_date"
                    FROM "matches"
                    WHERE "status" = 'FINISHED'
                        AND "competition_id" IN (${Prisma.join(competitionIds)})
                        AND "away_team_id" IN (${Prisma.join(teamIds)})
                ) AS "sides"
            ) AS "ranked"
            WHERE "rn" <= ${limitPerTeam}::bigint
            ORDER BY "team_id" ASC, "rn" ASC
        `;
        if (ranked.length === 0) return result;

        const matches = await prisma.match.findMany({
            where: { id: { in: [...new Set(ranked.map((r) => r.matchId))] } },
            include: { homeTeam: true, awayTeam: true },
        });
        const byId = new Map(matches.map((m) => [m.id, m]));

        // `ranked` already carries the per-team order (most recent first).
        for (const row of ranked) {
            const match = byId.get(row.matchId);
            const list = result.get(row.teamId);
            if (match && list) list.push(match);
        }
        return result;
    },
};
