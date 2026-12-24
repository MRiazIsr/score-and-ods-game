"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { logError } from "@/app/lib/errors";
import { feedRepository } from "@/app/server/db/repositories/feedRepository";
import { TOURNAMENT_CODES } from "@/app/server/modules/leagues/tournaments";

const Shown = z.tuple([z.enum(TOURNAMENT_CODES), z.boolean()]);
const Favorite = z.tuple([z.enum(["football", "hockey"]), z.number().int().positive().max(2_147_483_647), z.boolean()]);

/** Runs a change of the home page for the signed-in player. `change` returns false when it is refused. */
async function change(where: string, run: (userId: string) => Promise<boolean>): Promise<{ ok: boolean }> {
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) return { ok: false };
    try {
        if (!(await run(session.user.userId))) return { ok: false };
    } catch (err) {
        logError(`actions/feed.${where}`, err, { userId: session.user.userId });
        return { ok: false };
    }
    revalidatePath("/dashboard");
    return { ok: true };
}

export async function showTournament(code: string, shown: boolean): Promise<{ ok: boolean }> {
    const parsed = Shown.safeParse([code, shown]);
    if (!parsed.success) return { ok: false };
    return change("showTournament", async (me) => {
        await feedRepository.showTournament(me, ...parsed.data);
        return true;
    });
}

export async function setFavoriteTeam(sport: string, teamId: number, favorite: boolean): Promise<{ ok: boolean }> {
    const parsed = Favorite.safeParse([sport, teamId, favorite]);
    if (!parsed.success) return { ok: false };
    return change("setFavoriteTeam", (me) => feedRepository.setFavorite(me, ...parsed.data));
}
