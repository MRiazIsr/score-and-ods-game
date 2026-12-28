import { saveMatchScore } from "@/app/actions/matches";
import { saveNhlPick } from "@/app/actions/nhl";
import type { Sport } from "@/app/server/modules/leagues/tournaments";

/** What saves a pick of a sport. Its form holds PickFields. */
export const SAVE_PICK = { football: saveMatchScore, hockey: saveNhlPick } satisfies Record<Sport, unknown>;

interface PickFieldsProps {
    sport: Sport;
    id: number;
    /** Of a football match. */
    competitionId: number | null;
    home: number | null;
    away: number | null;
}

export function PickFields({ sport, id, competitionId, home, away }: PickFieldsProps) {
    return (
        <>
            <input type="hidden" name={sport === "hockey" ? "gameId" : "matchId"} value={id} />
            {competitionId !== null && <input type="hidden" name="competitionId" value={competitionId} />}
            <input type="hidden" name="homeScore" value={home ?? ""} />
            <input type="hidden" name="awayScore" value={away ?? ""} />
        </>
    );
}
