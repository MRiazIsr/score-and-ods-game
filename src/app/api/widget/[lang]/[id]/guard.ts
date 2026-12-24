import { createHash } from "crypto";
import type { User } from "@prisma/client";
import { NextResponse } from "next/server";
import { isLocale, type Locale } from "@/i18n/request";
import { logError } from "@/app/lib/errors";
import { clientIpOf, consumeRateLimit, type RateLimitResult } from "@/app/lib/rateLimit";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { kept } from "@/app/server/services/tableCache";
import type { WidgetLeague } from "@/app/server/services/widgetPlay";

// Many phones of one operator share an address, so its limit is wide.
const PER_ADDRESS = 300;
const PER_PLAYER = 60;
const MINUTE_MS = 60_000;

export type Params = { params: Promise<{ lang: string; id: string }> };

/** `keyHash`: of the key that came along, null without one. `player`: null for a key that nobody has yet. */
export interface Visitor { league: WidgetLeague; lang: Locale; keyHash: string | null; player: User | null }

export const json = (body: object, status = 200, headers?: Record<string, string>) =>
    NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const tooMany = ({ retryAfterSeconds }: RateLimitResult) => json({ error: "tooMany" }, 429, { "Retry-After": String(retryAfterSeconds) });

/** The checks all routes of the widget share. Cookies are not read: a session of the site means nothing here. */
export async function asVisitor(request: Request, { params }: Params, run: (visitor: Visitor) => Promise<NextResponse>): Promise<NextResponse> {
    try {
        const byAddress = consumeRateLimit(`widget:${clientIpOf(request)}`, PER_ADDRESS, MINUTE_MS);
        if (!byAddress.allowed) return tooMany(byAddress);

        const { lang, id } = await params;
        const league = isLocale(lang) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
            ? await kept(id, "widget", new Date(), () => privateLeagueRepository.forWidget(id)) : null;
        if (!league) return json({ error: "notFound" }, 404);

        const key = /^Widget ([\w-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1];
        const keyHash = key ? createHash("sha256").update(key).digest("hex") : null;
        const player = keyHash ? await userRepository.findByWidgetKey(id, keyHash) : null;
        if (player) {
            const byPlayer = consumeRateLimit(`widget:${player.id}`, PER_PLAYER, MINUTE_MS);
            if (!byPlayer.allowed) return tooMany(byPlayer);
            if (player.isBanned || player.isDeleted || (await privateLeagueRepository.isBanned(id, player.id))) return json({ error: "blocked" }, 403);
        }
        return await run({ league, lang: lang as Locale, keyHash, player });
    } catch (err) {
        logError("widget", err);
        return json({ error: "failed" }, 500);
    }
}

/** Every visitor of the website reads this, most of them never play: one answer serves all of them for 30 seconds. */
export const forAll = <T>({ league, lang, player }: Visitor, what: string, load: () => Promise<T>): Promise<T> =>
    player ? load() : kept(league.id, `widget ${what} ${lang}`, new Date(), load);
