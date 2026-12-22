"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";
import { betRepository } from "@/app/server/db/repositories/betRepository";
import { BetsService, type BetsData } from "@/app/server/services/BetsService";

const PlaceBetSchema = z.object({
    roundId: z.string().uuid(),
    stake: z.number().int().min(1).max(2_147_483_647), // the column is a 32-bit integer
    picks: z
        .array(
            z.object({
                matchId: z.number().int(),
                pick: z.enum(["HOME", "DRAW", "AWAY"]),
                odds: z.string().regex(/^\d{1,4}\.\d{2}$/),
            }),
        )
        .min(1)
        .max(50),
});

export type PlaceBetInput = z.infer<typeof PlaceBetSchema>;

export async function getBetsData(competitionId: number): Promise<BetsData | null> {
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return null;
    try {
        return await new BetsService().getBetsData(competitionId, session.user.userId);
    } catch (err) {
        logError("actions/bets.getBetsData", err, { competitionId });
        return null;
    }
}

export async function placeBet(input: PlaceBetInput): Promise<{ success: boolean; message: string }> {
    const t = await getTranslations("bets.place");
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return { success: false, message: t("signIn") };

    const parsed = PlaceBetSchema.safeParse(input);
    if (!parsed.success) return { success: false, message: t("invalid") };

    const { roundId, stake, picks } = parsed.data;
    try {
        const result = await betRepository.placeSlip(session.user.userId, roundId, stake, picks);
        return result.ok ? { success: true, message: t("placed") } : { success: false, message: t(result.reason) };
    } catch (err) {
        logError("actions/bets.placeBet", err, { userId: session.user.userId, roundId });
        return { success: false, message: t("failed") };
    }
}
