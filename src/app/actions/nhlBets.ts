"use server";

import { revalidatePath } from "next/cache";
import { NhlBetPick } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import type { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";
import { nhlWeekLabel } from "@/app/lib/nhlWeekLabel";
import { placeBetsSchema } from "@/app/lib/placeBetsSchema";
import { nhlBetRepository } from "@/app/server/db/repositories/nhlBetRepository";
import { getNhlBets, type NhlBetsData } from "@/app/server/services/nhlBets";

const PlaceNhlBetsSchema = placeBetsSchema(NhlBetPick);

export async function getNhlBetsData(): Promise<NhlBetsData | null> {
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return null;
    try {
        return await getNhlBets(session.user.userId, await nhlWeekLabel());
    } catch (err) {
        logError("actions/nhlBets.getNhlBetsData", err);
        return null;
    }
}

export async function placeNhlBets(input: z.infer<typeof PlaceNhlBetsSchema>): Promise<{ success: boolean; message: string }> {
    const t = await getTranslations("bets.place");
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return { success: false, message: t("signIn") };

    const parsed = PlaceNhlBetsSchema.safeParse(input);
    if (!parsed.success) return { success: false, message: t("invalid") };

    const { userId } = session.user;
    const { roundId, slips } = parsed.data;
    try {
        const result = await nhlBetRepository.placeSlips(
            userId,
            roundId,
            slips.map(({ stake, picks }) => ({ stake, picks: picks.map(({ matchId, pick, odds, line }) => ({ gameId: matchId, pick, odds, line: line ?? null })) })),
        );
        if (!result.ok) return { success: false, message: t(result.reason) };
    } catch (err) {
        logError("actions/nhlBets.placeNhlBets", err, { userId, roundId });
        return { success: false, message: t("failed") };
    }
    revalidatePath("/nhl/bets");
    return { success: true, message: t("placed", { count: slips.length }) };
}
