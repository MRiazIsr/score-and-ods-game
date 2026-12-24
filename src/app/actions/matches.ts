"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { Match, MatchdayTab } from "@/app/server/modules/competitions/types";
import { CompetitionsService, type TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";

const isValidScore = (n: number) => n >= 0 && n <= 99; // false for NaN

type SaveMatchScoreState =
    | {
          success: boolean;
          message: string;
      }
    | undefined;

export async function getCompetitionMatches(
    competitionId: number,
    tab: MatchdayTab,
): Promise<{ matches: Match[]; formByTeam: Record<number, TeamFormResult[]> }> {
    try {
        const service = new CompetitionsService();
        const session = await getSession();
        return await service.getCompetitionTabMatches(
            competitionId,
            tab,
            session.user.userId,
        );
    } catch (err) {
        logError("actions/matches.getCompetitionMatches", err, {
            competitionId,
            tabKind: tab.kind,
            tabValue: tab.kind === "matchday" ? tab.matchday : tab.stage,
        });
        return { matches: [], formByTeam: {} };
    }
}

export async function saveMatchScore(
    prevState: SaveMatchScoreState,
    formData: FormData,
): Promise<{ success: boolean; message: string }> {
    const competitionId = parseInt(formData.get("competitionId") as string);
    const matchId = parseInt(formData.get("matchId") as string);
    const homeScore = parseInt(formData.get("homeScore") as string);
    const awayScore = parseInt(formData.get("awayScore") as string);
    const matchDay = parseInt(formData.get("matchDay") as string);

    const t = await getTranslations("match.save");
    const session = await getSession();

    if (!session.isLoggedIn || !session.user?.userId) {
        return { success: false, message: t("signIn") };
    }

    if (
        isNaN(competitionId) ||
        isNaN(matchId) ||
        !isValidScore(homeScore) ||
        !isValidScore(awayScore)
    ) {
        return { success: false, message: t("invalid") };
    }

    try {
        const service = new CompetitionsService();
        await service.saveMatchScore(
            competitionId,
            matchId,
            { home: homeScore, away: awayScore },
            session.user.userId,
        );
        revalidatePath("/dashboard"); // the browser keeps preloaded pages, see the menu in header.tsx
        return { success: true, message: t("saved") };
    } catch (err) {
        logError("actions/matches.saveMatchScore", err, {
            userId: session.user.userId,
            competitionId,
            matchId,
            matchDay,
        });
        const started = err instanceof Error && err.message === "Match has already started";
        return { success: false, message: t(started ? "started" : "failed") };
    }
}
