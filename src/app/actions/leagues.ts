"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { withNext } from "@/app/lib/auth/nextPath";
import { logError } from "@/app/lib/errors";
import { cleanLeagueName } from "@/app/lib/leagueName";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { removePicture } from "@/app/server/services/pictureStorage";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

export interface CreateLeagueState {
    message?: string;
    nameError?: string;
    name?: string;
    /** What was ticked, so that an error does not lose it. */
    tournaments?: TournamentCode[];
}

/** What a league button got back. A success either leaves the page or refreshes it. */
export type LeagueActionState = { message: string } | null;

const Id = z.guid();

/** Any path empties the pages kept in the browser, so the preloaded lists of leagues are read again. */
const refresh = () => revalidatePath("/league/[id]", "page");

function toLeague(id: string): never {
    refresh();
    redirect(`/league/${id}`);
}

/** The signed-in player with a chosen username, or null. */
async function playerId(): Promise<string | null> {
    const session = await getSession();
    return session.isLoggedIn && !session.needsUsername && session.user?.userId ? session.user.userId : null;
}

export async function createLeague(_: CreateLeagueState, formData: FormData): Promise<CreateLeagueState> {
    const t = await getTranslations("privateLeague.errors");
    const userId = await playerId();
    if (!userId) redirect(withNext("/login", "/league/new"));

    const raw = formData.get("name")?.toString() ?? "";
    const name = cleanLeagueName(raw);
    const tournaments = tournamentCodes(formData.getAll("tournaments"));
    if (!name) return { nameError: t("name"), name: raw, tournaments };
    if (tournaments.length === 0) return { message: t("tournaments"), name: raw, tournaments };

    let league: { id: string } | null;
    try {
        league = await privateLeagueRepository.create(userId, name, tournaments);
    } catch (err) {
        logError("actions/leagues.createLeague", err, { userId });
        return { message: t("failed"), name: raw, tournaments };
    }
    if (!league) return { message: t("tooMany"), name: raw, tournaments };
    toLeague(league.id);
}

export async function joinLeague(code: string): Promise<LeagueActionState> {
    const t = await getTranslations("privateLeague.errors");
    const userId = await playerId();
    if (!userId) redirect(withNext("/login", `/j/${encodeURIComponent(code)}`));

    let result;
    try {
        result = await privateLeagueRepository.join(code, userId);
    } catch (err) {
        logError("actions/leagues.joinLeague", err, { userId });
        return { message: t("failed") };
    }
    if (!result.ok) return { message: t(result.reason) };
    toLeague(result.leagueId);
}

/** Runs a change to a league. `change` returns false when the player may not do it. */
async function changeLeague(
    tag: string,
    ids: string[],
    change: (userId: string) => Promise<boolean>,
    done: () => void,
): Promise<LeagueActionState> {
    const t = await getTranslations("privateLeague.errors");
    const userId = await playerId();
    if (!userId) redirect("/login");
    try {
        if (!ids.every((id) => Id.safeParse(id).success) || !(await change(userId))) return { message: t("notAllowed") };
    } catch (err) {
        logError(`actions/leagues.${tag}`, err, { userId, leagueId: ids[0] });
        return { message: t("failed") };
    }
    done(); // may redirect, which throws
    return null;
}

const toLeagues = () => {
    refresh();
    redirect("/leagues");
};

export async function leaveLeague(id: string): Promise<LeagueActionState> {
    return changeLeague("leaveLeague", [id], (me) => privateLeagueRepository.leave(id, me), toLeagues);
}

export async function deleteLeague(id: string): Promise<LeagueActionState> {
    return changeLeague(
        "deleteLeague",
        [id],
        async (me) => {
            const pictures = await privateLeagueRepository.delete(id, me);
            await Promise.all((pictures ?? []).map(removePicture));
            return pictures !== null;
        },
        toLeagues,
    );
}

export async function removeLeagueMember(id: string, userId: string): Promise<LeagueActionState> {
    return changeLeague("removeLeagueMember", [id, userId], (me) => privateLeagueRepository.removeMember(id, me, userId), refresh);
}

export async function replaceLeagueInvite(id: string): Promise<LeagueActionState> {
    return changeLeague("replaceLeagueInvite", [id], (me) => privateLeagueRepository.replaceInvite(id, me), refresh);
}

export async function setLeagueTournaments(id: string, codes: string[]): Promise<LeagueActionState> {
    const tournaments = tournamentCodes(Array.isArray(codes) ? codes : []);
    if (tournaments.length === 0) return { message: (await getTranslations("privateLeague.errors"))("tournaments") };
    return changeLeague("setLeagueTournaments", [id], (me) => privateLeagueRepository.setTournaments(id, me, tournaments), refresh);
}

export async function renameLeague(id: string, raw: string): Promise<LeagueActionState> {
    const name = typeof raw === "string" ? cleanLeagueName(raw) : null;
    if (!name) return { message: (await getTranslations("privateLeague.errors"))("name") };
    return changeLeague("renameLeague", [id], (me) => privateLeagueRepository.rename(id, me, name), refresh);
}
