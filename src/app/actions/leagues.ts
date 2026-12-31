"use server";

import { ChannelGameMode } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { withNext } from "@/app/lib/auth/nextPath";
import { playerId } from "@/app/lib/auth/playerId";
import { logError } from "@/app/lib/errors";
import { cleanLeagueName } from "@/app/lib/leagueName";
import { readSites } from "@/app/lib/widgetSites";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { removePicture } from "@/app/server/services/pictureStorage";
import { forgetTables } from "@/app/server/services/tableCache";
import { OwnRules, type RulePoints } from "@/app/server/modules/scoring";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

export interface CreateLeagueState {
    message?: string;
    nameError?: string;
    name?: string;
    /** What was ticked, so that an error does not lose it. */
    tournaments?: TournamentCode[];
    isPublic?: boolean;
}

/** What a league button got back. A success either leaves the page or refreshes it. */
export type LeagueActionState = { message: string } | null;

const Id = z.guid();
/** See wireId: football is negative. */
const GameIds = z.array(z.int().min(-2_147_483_647).max(2_147_483_647)).max(400);

/** Any path empties the pages kept in the browser, so the preloaded lists of leagues are read again. */
const refresh = () => revalidatePath("/league/[id]", "page");

function toLeague(id: string): never {
    refresh();
    redirect(`/league/${id}`);
}

export async function createLeague(_: CreateLeagueState, formData: FormData): Promise<CreateLeagueState> {
    const t = await getTranslations("privateLeague.errors");
    const userId = await playerId();
    if (!userId) redirect(withNext("/login", "/league/new"));

    const raw = formData.get("name")?.toString() ?? "";
    const name = cleanLeagueName(raw);
    const tournaments = tournamentCodes(formData.getAll("tournaments"));
    const isPublic = formData.has("public");
    const typed = { name: raw, tournaments, isPublic };
    if (!name) return { nameError: t("name"), ...typed };
    if (tournaments.length === 0) return { message: t("tournaments"), ...typed };

    let league: { id: string } | null;
    try {
        league = await privateLeagueRepository.create(userId, name, tournaments, isPublic);
    } catch (err) {
        logError("actions/leagues.createLeague", err, { userId });
        return { message: t("failed"), ...typed };
    }
    if (!league) return { message: t("tooMany"), ...typed };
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
    forgetTables(result.leagueId);
    toLeague(result.leagueId);
}

export async function joinPublicLeague(id: string): Promise<LeagueActionState> {
    const t = await getTranslations("privateLeague.errors");
    const userId = await playerId();
    if (!userId) redirect(withNext("/login", "/leagues"));
    if (!Id.safeParse(id).success) return { message: t("notAllowed") };

    let result;
    try {
        result = await privateLeagueRepository.joinPublic(id, userId);
    } catch (err) {
        logError("actions/leagues.joinPublicLeague", err, { userId, leagueId: id });
        return { message: t("failed") };
    }
    // Deleted, or private by now.
    if (!result.ok) return { message: t(result.reason === "notFound" ? "notAllowed" : result.reason) };
    forgetTables(result.leagueId);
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
    return changeLeague("leaveLeague", [id], (me) => privateLeagueRepository.leave(id, me), () => { forgetTables(id); toLeagues(); });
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
    return changeLeague("removeLeagueMember", [id, userId], (me) => privateLeagueRepository.removeMember(id, me, userId), () => { forgetTables(id); refresh(); });
}

export async function banLeagueMember(id: string, userId: string): Promise<LeagueActionState> {
    return changeLeague("banLeagueMember", [id, userId], (me) => privateLeagueRepository.ban(id, me, userId), () => { forgetTables(id); refresh(); });
}

export async function unbanLeagueMember(id: string, userId: string): Promise<LeagueActionState> {
    return changeLeague("unbanLeagueMember", [id, userId], (me) => privateLeagueRepository.unban(id, me, userId), refresh);
}

export async function replaceLeagueInvite(id: string): Promise<LeagueActionState> {
    return changeLeague("replaceLeagueInvite", [id], (me) => privateLeagueRepository.replaceInvite(id, me), refresh);
}

export async function setLeagueTournaments(id: string, codes: string[]): Promise<LeagueActionState> {
    const tournaments = tournamentCodes(Array.isArray(codes) ? codes : []);
    if (tournaments.length === 0) return { message: (await getTranslations("privateLeague.errors"))("tournaments") };
    return changeLeague("setLeagueTournaments", [id], (me) => privateLeagueRepository.setTournaments(id, me, tournaments), () => { forgetTables(id); refresh(); });
}

/** Null: our rules again. */
export async function setLeagueRules(id: string, points: RulePoints | null): Promise<LeagueActionState> {
    const own = points && OwnRules.safeParse({ ...points, module: "own" });
    if (own && !own.success) return { message: (await getTranslations("privateLeague.errors"))("rules") };
    return changeLeague("setLeagueRules", [id], (me) => privateLeagueRepository.setRules(id, me, own && own.data), () => { forgetTables(id); refresh(); });
}

/** Whether all matches of the league count, or those its owner ticks. With Telegram on, the bot posts them. */
export async function setLeagueGameMode(id: string, mode: ChannelGameMode): Promise<LeagueActionState> {
    return changeLeague("setLeagueGameMode", [id], async (me) =>
        z.enum(ChannelGameMode).safeParse(mode).success && privateLeagueRepository.setGameMode(id, me, mode, new Date()), () => { forgetTables(id); refresh(); });
}

/** `gameIds`: all ticks. Those that are left out are removed. */
export async function selectLeagueGames(id: string, gameIds: number[]): Promise<LeagueActionState> {
    return changeLeague("selectLeagueGames", [id], async (me) =>
        GameIds.safeParse(gameIds).success && privateLeagueRepository.selectGames(id, me, gameIds, new Date()), () => { forgetTables(id); refresh(); });
}

export async function setLeaguePublic(id: string, isPublic: boolean): Promise<LeagueActionState> {
    return changeLeague("setLeaguePublic", [id], (me) => privateLeagueRepository.setPublic(id, me, isPublic === true), refresh);
}

/** The websites that may show the widget: with the first one it is on. */
export async function setWidgetSites(id: string, raw: string): Promise<LeagueActionState> {
    const sites = readSites(String(raw));
    if (typeof sites === "string" || !sites.length) return { message: (await getTranslations("privateLeague.errors"))(sites === "tooManySites" ? "tooManySites" : "site") };
    return changeLeague("setWidgetSites", [id], (me) => privateLeagueRepository.setWidgetSites(id, me, sites), () => { forgetTables(id); refresh(); });
}

/** The players and their points stay in the league. */
export async function switchWidgetOff(id: string): Promise<LeagueActionState> {
    return changeLeague("switchWidgetOff", [id], (me) => privateLeagueRepository.setWidgetSites(id, me, []), () => { forgetTables(id); refresh(); });
}

export async function renameLeague(id: string, raw: string): Promise<LeagueActionState> {
    const name = typeof raw === "string" ? cleanLeagueName(raw) : null;
    if (!name) return { message: (await getTranslations("privateLeague.errors"))("name") };
    return changeLeague("renameLeague", [id], (me) => privateLeagueRepository.rename(id, me, name), refresh);
}
