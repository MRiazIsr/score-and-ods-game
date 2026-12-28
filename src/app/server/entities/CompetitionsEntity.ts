import { TOURNAMENT_CODES, TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";

export class CompetitionsEntity {
    static competitionsIds = {
        ENGLISH_PREMIER_LEAGUE_ID: TOURNAMENTS.PL.competitionId,
        CHAMPIONS_LEAGUE_ID: TOURNAMENTS.CL.competitionId,
    };

    static readonly competitionsIdArray: number[] = TOURNAMENT_CODES.flatMap((code) => TOURNAMENTS[code].competitionId ?? []);
}
