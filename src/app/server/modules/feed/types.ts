import type { Match } from "@/app/server/modules/competitions/types";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { NhlGameView } from "@/app/server/services/nhlGames";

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
    /** The one that is shown, e.g. "Man United". */
    name: string;
    /** For the search. */
    fullName: string;
    crest: string;
}

export type FeedKind = "live" | "upcoming" | "settled";

/** A match of any sport. */
export type FeedItem = { startsAt: string } & ({ sport: "football"; match: Match } | { sport: "hockey"; game: NhlGameView });

/** Match ids of the two sports overlap as well. */
export function feedKey(item: FeedItem): string {
    return `${item.sport}:${item.sport === "football" ? item.match.id : item.game.id}`;
}
