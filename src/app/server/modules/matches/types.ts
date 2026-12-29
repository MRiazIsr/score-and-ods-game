import type { MatchStatus, Prisma } from "@prisma/client";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { MatchView } from "@/app/server/services/matchView";
import type { ScoreTuple } from "@/app/server/modules/scoring/standard";

/** Which matches of a tournament: a season, some days ("YYYY-MM-DD" in its calendar), or all. */
export type MatchPart = { season: string } | { from: string; to: string } | { all: true };

/** For raw SQL: the table of matches, always "n", the condition, and their predictions, always "pr". */
export interface MatchSql { matches: Prisma.Sql; where: Prisma.Sql; predictions: Prisma.Sql; on: Prisma.Sql; startsAt: Prisma.Sql }

export type PickResult = "saved" | "closed" | "unknown";

/** Where the matches of one sport come from. Nothing outside this folder has to know its tables. */
export interface MatchSource {
    /** In order of start, with the prediction of this player only. */
    find(code: TournamentCode, which: { since: Date; until?: Date } | { ids: number[] }, userId: string | null, now: Date, limit?: number): Promise<MatchView[]>;
    /** Call it only for a match that is open. */
    save(userId: string, matchId: number, pick: ScoreTuple, now?: Date): Promise<PickResult>;
    /** The season that is running now, or null when none is loaded. `endDate`: only where the sport gives one, see seasonIsOver. */
    currentSeason(code: TournamentCode): Promise<{ season: string; endDate?: string | null } | null>;
    /** Undefined when the sport gives none, null when unknown, see seasonIsOver. */
    seasonEnd(season: string): Promise<string | null | undefined>;
    seasonMatches(season: string): Promise<{ status: MatchStatus; day: string }[]>;
    sql(code: TournamentCode, part: MatchPart): MatchSql;
}
