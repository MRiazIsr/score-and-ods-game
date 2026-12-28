"use server";

import { revalidatePath } from "next/cache";
import { BetPick } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";
import { placeBetsSchema, type BetOrder } from "@/app/lib/placeBetsSchema";
import { betRepository } from "@/app/server/db/repositories/betRepository";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { getTournamentBets, type TournamentBets } from "@/app/server/services/tournamentBets";

const PlaceBetsSchema = placeBetsSchema(BetPick);

/** Of any tournament. */
export async function loadBets(code: TournamentCode): Promise<TournamentBets | null> {
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return null;
    try {
        return await getTournamentBets(code, session.user.userId);
    } catch (err) {
        logError("actions/bets.loadBets", err, { code });
        return null;
    }
}

export async function placeBets(input: BetOrder): Promise<{ success: boolean; message: string }> {
    const t = await getTranslations("bets.place");
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return { success: false, message: t("signIn") };

    const parsed = PlaceBetsSchema.safeParse(input);
    if (!parsed.success) return { success: false, message: t("invalid") };

    const { roundId, slips } = parsed.data;
    try {
        const result = await betRepository.placeSlips(session.user.userId, roundId, slips);
        if (!result.ok) return { success: false, message: t(result.reason) };
        revalidatePath("/bets"); // the browser keeps preloaded pages, see the menu in header.tsx
        return { success: true, message: t("placed", { count: slips.length }) };
    } catch (err) {
        logError("actions/bets.placeBets", err, { userId: session.user.userId, roundId });
        return { success: false, message: t("failed") };
    }
}
