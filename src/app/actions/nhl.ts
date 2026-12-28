"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";

const Score = z.string().regex(/^\d{1,2}$/).transform(Number);
const PickSchema = z.object({
    gameId: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().max(2_147_483_647)), // the column is a 32-bit integer
    homeScore: Score,
    awayScore: Score,
});

type SaveNhlPickState = { success: boolean; message: string } | undefined;

export async function saveNhlPick(_prev: SaveNhlPickState, formData: FormData): Promise<{ success: boolean; message: string }> {
    const t = await getTranslations("match.save");
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return { success: false, message: t("signIn") };

    const parsed = PickSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { success: false, message: t("invalid") };

    const { gameId, homeScore, awayScore } = parsed.data;
    try {
        const result = await nhlRepository.savePrediction(session.user.userId, gameId, homeScore, awayScore);
        if (result === "closed") return { success: false, message: t("started") };
        if (result === "unknown") return { success: false, message: t("failed") };
    } catch (err) {
        logError("actions/nhl.saveNhlPick", err, { userId: session.user.userId, gameId });
        return { success: false, message: t("failed") };
    }
    revalidatePath("/dashboard"); // the browser keeps preloaded pages, see the menu in header.tsx
    return { success: true, message: t("saved") };
}
