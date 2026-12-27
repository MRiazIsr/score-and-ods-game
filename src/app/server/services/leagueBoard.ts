import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import type { ScoreBoardEntry, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { CompetitionsService } from "@/app/server/services/auth/CompetitionsService";
import { mondayOf, nhlToday } from "@/app/server/services/nhlWeek";
import { bestFirst, scoreboardEntries, sumEntries, type ScoreboardRow } from "@/app/server/services/scoreboardEntries";

async function nhlRows(period: ScoreBoardPeriod, userIds: string[] | undefined, now: Date): Promise<ScoreboardRow[]> {
    if (period === "all") return nhlRepository.scoreboardRows({ userIds });
    const season = await nhlRepository.currentSeason();
    if (season === null) return [];
    if (period === "season") return nhlRepository.scoreboardRows({ season, userIds });
    const monday = mondayOf(nhlToday(now));
    const week = (await nhlRepository.weeks(season)).find((w) => w.start === monday)?.week;
    return week === undefined ? [] : nhlRepository.scoreboardRows({ season, week, userIds }); // no games this week
}

/** The NHL table: of everybody, or of these players only. */
export async function nhlEntries(period: ScoreBoardPeriod, userIds?: string[], now: Date = new Date()): Promise<ScoreBoardEntry[]> {
    const [rows, users] = await Promise.all([nhlRows(period, userIds, now), userRepository.findAllForLeaderboard(userIds, { siteOnly: true })]);
    return scoreboardEntries(rows, users);
}

/** The table of one tournament: of everybody, or of these players only. */
export async function tournamentEntries(code: TournamentCode, period: ScoreBoardPeriod, userIds?: string[], now: Date = new Date()): Promise<ScoreBoardEntry[]> {
    const { competitionId } = TOURNAMENTS[code];
    if (competitionId === null) return nhlEntries(period, userIds, now);
    return (await new CompetitionsService().getScoreBoardData(competitionId, period, userIds)).entries;
}

/**
 * The table of a private league: the plain sum over its tournaments. Players equal in everything stand in the order of
 * `memberIds`, the order they joined, because prizes go by the places.
 */
export async function leagueEntries(codes: TournamentCode[], period: ScoreBoardPeriod, memberIds: string[], now: Date = new Date()): Promise<ScoreBoardEntry[]> {
    const boards = codes.map((code) => tournamentEntries(code, period, memberIds, now));
    const joined = new Map(memberIds.map((id, i) => [id, i]));
    return sumEntries(await Promise.all(boards)).sort((a, b) => bestFirst(a, b) || joined.get(a.userId)! - joined.get(b.userId)!);
}
