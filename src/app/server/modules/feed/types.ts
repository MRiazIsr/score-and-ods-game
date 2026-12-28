import type { Sport, TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { MatchView } from "@/app/server/services/matchView";

/** What the player wants on the home page. */
export interface FeedPrefs {
    hidden: TournamentCode[];
    /** Favourite teams. The ids of the two sports overlap. */
    teams: Record<Sport, number[]>;
}

export interface FeedTeam {
    id: number;
    sport: Sport;
    tournament: TournamentCode;
    /** The one that is shown, e.g. "Man United". */
    name: string;
    /** For the search. */
    fullName: string;
    crest: string;
}

export type FeedKind = "live" | "upcoming" | "settled";

/** Match ids of the two sports overlap as well. */
export function feedKey({ sport, id }: Pick<MatchView, "sport" | "id">): string {
    return `${sport}:${id}`;
}
