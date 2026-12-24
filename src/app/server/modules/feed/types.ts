import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";

export type Sport = "football" | "hockey";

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
    name: string;
    crest: string;
}
