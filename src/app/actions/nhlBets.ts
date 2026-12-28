"use server";

import { revalidatePath } from "next/cache";
import { NhlBetPick } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";
import { placeBetsSchema, type BetOrder } from "@/app/lib/placeBetsSchema";
import { nhlBetRepository } from "@/app/server/db/repositories/nhlBetRepository";

const PlaceNhlBetsSchema = placeBetsSchema(NhlBetPick);

export async function placeNhlBets(input: BetOrder): Promise<{ success: boolean; message: string }> {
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
    revalidatePath("/bets"); // the browser keeps preloaded pages, see the menu in header.tsx
    return { success: true, message: t("placed", { count: slips.length }) };
}
