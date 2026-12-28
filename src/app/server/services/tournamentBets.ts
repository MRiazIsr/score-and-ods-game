import type { BetPick, NhlBetPick } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import type { BoardData } from "@/app/client/components/bets/BetsBoard";
import { stageLabel } from "@/app/client/lib/stageLabel";
import { nhlWeekLabel } from "@/app/lib/nhlWeekLabel";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { BetsService } from "@/app/server/services/BetsService";
import { getNhlBets } from "@/app/server/services/nhlBets";

export type TournamentBets = BoardData<BetPick | NhlBetPick>;

/** Stages where the matchday alone names the round. */
const LEAGUE_STAGES = ["", "REGULAR_SEASON", "LEAGUE_STAGE", "GROUP_STAGE"];

/** The betting game of one tournament, or null before its schedule is loaded. */
export async function getTournamentBets(code: TournamentCode, userId: string): Promise<TournamentBets | null> {
    const { competitionId } = TOURNAMENTS[code];
    if (competitionId === null) return getNhlBets(userId, await nhlWeekLabel());

    const t = await getTranslations();
    return new BetsService().getBetsData(competitionId, userId, ({ stage, matchday }) =>
        [LEAGUE_STAGES.includes(stage) ? "" : stageLabel(t, stage), matchday > 0 ? t("competition.mdLabel", { md: matchday }) : ""].filter(Boolean).join(" · "),
    );
}
