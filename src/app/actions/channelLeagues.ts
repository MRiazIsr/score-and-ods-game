"use server";

import { ChannelGameMode } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { LeagueActionState } from "@/app/actions/leagues";
import { playerId } from "@/app/lib/auth/playerId";
import { logError } from "@/app/lib/errors";
import { cleanLeagueName } from "@/app/lib/leagueName";
import { readPromoLink } from "@/app/lib/promoLink";
import { consumeRateLimit } from "@/app/lib/rateLimit";
import { channelLeagueRepository as leagues, type ChannelSettings } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { postNow } from "@/app/server/modules/telegram/posting";
import { isTimeZone } from "@/app/server/modules/telegram/schedule";
import { forgetTables } from "@/app/server/services/tableCache";
import { tournamentCodes } from "@/app/server/modules/leagues/tournaments";
import { createBotApi } from "@/app/server/modules/telegram/botApi";
import { telegramConfig } from "@/app/server/modules/telegram/config";

export interface ChannelSettingsState {
    message?: string;
    errors?: Partial<Record<keyof ChannelSettings, string>>;
    saved?: boolean;
}

type Message = { message: string };

const PER_MINUTE = 10;

const Id = z.guid();
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Settings = z.object({
    name: z.string().transform((raw, ctx) => cleanLeagueName(raw) ?? (ctx.addIssue("name"), z.NEVER)),
    mode: z.enum(ChannelGameMode),
    // An offset such as "+03:00" is a zone for Intl, but it does not know summer time.
    timeZone: z.string().max(64).refine((zone) => !/^[+-]/.test(zone) && isTimeZone(zone)),
    gamesTime: Time,
    resultsTime: Time,
});
/** See wireId: football is negative. */
const GameIds = z.array(z.int().min(-2_147_483_647).max(2_147_483_647)).max(400);

const errorTexts = () => getTranslations("channels.errors");
/** The league is also in the lists of the site, which the browser keeps. */
const refreshLeagues = () => revalidatePath("/league/[id]", "page");
/** The choice of games is on the page of the league, the rest is in its tab. */
const refresh = () => {
    revalidatePath("/league/[id]/telegram", "page");
    refreshLeagues();
};
const tooOften = (action: string, me: string) => !consumeRateLimit(`channels.${action}:${me}`, PER_MINUTE, 60_000).allowed;

/** The checks all actions share. `act` gives nothing when the player may not do it; a message means that nothing was changed. */
async function asPlayer<T>(tag: string, ids: string[], act: (me: string) => Promise<T | false | null>): Promise<T | Message> {
    const t = await errorTexts();
    const me = await playerId();
    if (!me) return { message: t("signedOut") };
    try {
        const allowed = telegramConfig() && ids.every((id) => Id.safeParse(id).success);
        return (allowed && (await act(me))) || { message: t("notAllowed") };
    } catch (err) {
        logError(`actions/channelLeagues.${tag}`, err, { userId: me, leagueId: ids[0] });
        return { message: t("failed") };
    }
}

async function parseSettings(form: FormData): Promise<{ data: ChannelSettings } | { errors: ChannelSettingsState["errors"] }> {
    const parsed = Settings.safeParse(Object.fromEntries(form));
    if (parsed.success) return parsed;
    const t = await errorTexts();
    const fields = new Set(parsed.error.issues.map((issue) => issue.path[0] as keyof ChannelSettings));
    return { errors: Object.fromEntries([...fields].map((field) => [field, t(field)])) };
}

export async function createChannelLeague(_: ChannelSettingsState, form: FormData): Promise<ChannelSettingsState> {
    const settings = await parseSettings(form);
    if ("errors" in settings) return settings;
    const t = await errorTexts();
    const tournaments = tournamentCodes(form.getAll("tournaments"));
    if (!tournaments.length) return { message: t("tournaments") };
    const result = await asPlayer("createChannelLeague", [], async (me) => {
        const made = await leagues.create(me, settings.data, tournaments);
        return typeof made === "string" ? { message: t(made) } : made;
    });
    if ("message" in result) return result;
    refreshLeagues();
    redirect(`/league/${result.id}/telegram`);
}

export async function saveChannelSettings(id: string, _: ChannelSettingsState, form: FormData): Promise<ChannelSettingsState> {
    const settings = await parseSettings(form);
    if ("errors" in settings) return settings;
    const result = await asPlayer("saveChannelSettings", [id], (me) => leagues.saveSettings(id, me, settings.data, new Date()));
    if (result !== true) return result;
    refresh();
    return { saved: true };
}

export async function setChannelMode(id: string, mode: ChannelGameMode): Promise<LeagueActionState> {
    const result = await asPlayer("setChannelMode", [id], async (me) => {
        if (!Settings.shape.mode.safeParse(mode).success) return false;
        const league = await leagues.findForOwner(id, me);
        return league && leagues.saveSettings(id, me, { ...league, mode }, new Date());
    });
    if (result !== true) return result;
    refresh();
    return null;
}

/** `gameIds`: all ticks. Those that are left out are removed. */
export async function selectChannelGames(id: string, gameIds: number[]): Promise<LeagueActionState> {
    const result = await asPlayer("selectChannelGames", [id], async (me) =>
        GameIds.safeParse(gameIds).success && leagues.selectGames(id, me, gameIds, new Date()));
    if (result !== true) return result;
    refresh();
    return null;
}

/** Where the advertising banner leads. An empty one takes the banner off the mini app. */
export async function setPromoLink(id: string, raw: string): Promise<LeagueActionState> {
    const t = await errorTexts();
    const url = readPromoLink(String(raw));
    if (!url && String(raw).trim()) return { message: t("promoLink") };
    const result = await asPlayer("setPromoLink", [id], (me) => privateLeagueRepository.setPromoLink(id, me, url));
    if (result !== true) return result;
    refresh();
    return null;
}

/** The link that opens the bot with a new code. */
export async function connectChannel(id: string): Promise<{ url: string } | Message> {
    const t = await errorTexts();
    return asPlayer("connectChannel", [id], async (me) => {
        if (tooOften("connect", me)) return { message: t("tooOften") };
        const code = await leagues.newConnectCode(id, me, new Date());
        return code !== null && { url: `https://t.me/${telegramConfig()!.username}?start=${code}` };
    });
}

/** `day` is the one the page showed. `ok`: nothing for the admin to check or repair. */
export async function postChannelNow(id: string, day: string): Promise<{ ok: boolean; message: string }> {
    const [t, errors] = await Promise.all([getTranslations("channels.outcome"), errorTexts()]);
    const outcome = await asPlayer("postChannelNow", [id], async (me) => {
        if (!z.iso.date().safeParse(day).success) return null;
        if (tooOften("post", me)) return { message: errors("tooOften") };
        const league = await leagues.findForOwner(id, me);
        return league && postNow(league, day, createBotApi(telegramConfig()!.token)).catch((err) => {
            // It may have failed after the post was sent.
            logError("actions/channelLeagues.postChannelNow", err, { userId: me, leagueId: id });
            return "unknown" as const;
        });
    });
    if (typeof outcome !== "string") return { ok: false, message: outcome.message };
    refresh();
    return { ok: !["changed", "refused", "unknown"].includes(outcome), message: t(outcome) };
}

export async function setChannelPlayerHidden(id: string, userId: string, hidden: boolean): Promise<LeagueActionState> {
    const result = await asPlayer("setChannelPlayerHidden", [id, userId], async (me) =>
        typeof hidden === "boolean" && channelTableRepository.setHidden(id, me, userId, hidden));
    if (result !== true) return result;
    forgetTables(id);
    refresh();
    return null;
}
