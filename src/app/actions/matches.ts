"use server";

import { z } from "zod";
import { Match, MatchdayTab } from "@/app/server/modules/competitions/types";
import { CompetitionsService, type TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { getSession } from "@/app/actions/auth";
import { friendlyMessage, logError } from "@/app/lib/errors";

/**
 * Server-side shape of a prediction submission.
 * FormData is client-controlled, so ids and goals are range-checked here.
 * Kept next to its only consumer: lib/auth/definitions.ts holds the auth form
 * schemas and session options, and a prediction is not an auth concern.
 * Not exported — every export of a "use server" module must be an async function.
 */
const SaveMatchScoreSchema = z.object({
    competitionId: z.number().int().positive(),
    matchId: z.number().int().positive(),
    homeScore: z.number().int().min(0).max(99),
    awayScore: z.number().int().min(0).max(99),
});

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
    const session = await getSession();

    if (!session.isLoggedIn || !session.user?.userId) {
        return { success: false, message: "Please sign in to save your prediction." };
    }

    // parseInt turns missing / non-numeric values into NaN, which zod rejects.
    const validatedFields = SaveMatchScoreSchema.safeParse({
        competitionId: parseInt(formData.get("competitionId") as string),
        matchId: parseInt(formData.get("matchId") as string),
        homeScore: parseInt(formData.get("homeScore") as string),
        awayScore: parseInt(formData.get("awayScore") as string),
    });

    if (!validatedFields.success) {
        return { success: false, message: "Invalid data provided." };
    }

    const { competitionId, matchId, homeScore, awayScore } = validatedFields.data;
    // Knockout matches have no matchday, so this stays log-only and is never validated.
    const matchDay = formData.get("matchDay")?.toString() || undefined;

    try {
        const service = new CompetitionsService();
        await service.saveMatchScore(
            competitionId,
            matchId,
            { home: homeScore, away: awayScore },
            session.user.userId,
        );
        return { success: true, message: "Score saved successfully!" };
    } catch (err) {
        logError("actions/matches.saveMatchScore", err, {
            userId: session.user.userId,
            competitionId,
            matchId,
            matchDay,
        });
        return { success: false, message: friendlyMessage(err, "Failed to save score.") };
    }
}
