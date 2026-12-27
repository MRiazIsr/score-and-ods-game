"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { playerId } from "@/app/lib/auth/playerId";
import { logError } from "@/app/lib/errors";
import { markHanded, PrizeInput, removePrizes, savePrizeNote, savePrizes, type PrizeRefusal } from "@/app/server/services/prizes";
import { forgetTables } from "@/app/server/services/tableCache";
import type { LeagueActionState } from "./leagues";

const Id = z.guid();
const Target = PrizeInput.pick({ kind: true, tournament: true });

/** Runs a change to the prizes of a league. The services check that the league is the player's. */
async function changePrizes(
    tag: string,
    leagueId: string,
    change: (userId: string) => Promise<PrizeRefusal | "notOwner" | "note" | null>,
): Promise<LeagueActionState> {
    const t = await getTranslations("prizes.errors");
    const tLeague = await getTranslations("privateLeague.errors");
    const userId = await playerId();
    if (!userId) redirect("/login");
    try {
        const refused = Id.safeParse(leagueId).success ? await change(userId) : "notOwner";
        if (refused === "notOwner") return { message: tLeague("notAllowed") };
        if (refused) return { message: typeof refused === "object" ? t("placeTwice", { place: refused.twice }) : t(refused) };
    } catch (err) {
        logError(`actions/prizes.${tag}`, err, { userId, leagueId });
        return { message: tLeague("failed") };
    }
    forgetTables(leagueId);
    revalidatePath("/league/[id]", "page");
    return null;
}

export async function saveLeaguePrizes(leagueId: string, input: unknown): Promise<LeagueActionState> {
    return changePrizes("saveLeaguePrizes", leagueId, async (me) => {
        const read = PrizeInput.safeParse(input);
        // The form sends numbers only, so a wrong shape is a place that is not a whole number.
        return read.success ? savePrizes(leagueId, me, read.data) : "place";
    });
}

export async function removeLeaguePrizes(leagueId: string, target: unknown): Promise<LeagueActionState> {
    return changePrizes("removeLeaguePrizes", leagueId, async (me) => {
        const read = Target.safeParse(target);
        return read.success ? removePrizes(leagueId, me, read.data) : "notOwner";
    });
}

export async function saveLeaguePrizeNote(leagueId: string, note: string): Promise<LeagueActionState> {
    return changePrizes("saveLeaguePrizeNote", leagueId, async (me) =>
        (await savePrizeNote(leagueId, me, String(note))) ? null : "note");
}

export async function setPrizeHandedOver(leagueId: string, awardId: string, handed: boolean): Promise<LeagueActionState> {
    return changePrizes("setPrizeHandedOver", leagueId, async (me) =>
        Id.safeParse(awardId).success && (await markHanded(leagueId, me, awardId, handed === true)) ? null : "notOwner");
}
