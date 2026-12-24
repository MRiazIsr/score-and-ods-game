import type { Match } from "@/app/server/modules/competitions/types";

/** The status can lag behind kickoff by up to an hour (fetcher interval), so the kickoff time decides too. */
export function isPredictionOpen(match: Pick<Match, "isStarted" | "status">): boolean {
    return !match.isStarted && (match.status === "SCHEDULED" || match.status === "TIMED");
}
