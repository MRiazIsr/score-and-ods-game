import { NextResponse, type NextRequest } from "next/server";
import { NEXT_PATH_HEADER } from "@/app/lib/auth/nextPath";
import { logError } from "@/app/lib/errors";
import { clientIpFromHeaders, consumeRateLimit } from "@/app/lib/rateLimit";
import { frameAncestors } from "@/app/lib/widgetSites";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";

export function proxy(request: NextRequest) {
    return request.nextUrl.pathname.startsWith("/widget/") ? widget(request) : protectedPage(request);
}

/** Tells the protected layout which page was asked for, so that sign-in can lead back to it. */
function protectedPage(request: NextRequest) {
    const { pathname, searchParams } = request.nextUrl;
    const query = new URLSearchParams(searchParams);
    query.delete("_rsc"); // added by the Next.js router
    const headers = new Headers(request.headers);
    headers.set(NEXT_PATH_HEADER, query.size ? `${pathname}?${query}` : pathname);
    return NextResponse.next({ request: { headers } });
}

const WIDGET = /^\/widget\/(?:ru|en)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
/**
 * Of one league. A busy website must not take the site and the mini app down: this is less than half of what the server carries.
 * shortcut: the widgets of all leagues together have no limit, add one or a cache in front when several busy websites have one
 */
const WIDGETS_PER_MINUTE = 300;
/** Of one address, or a single visitor could use up the ceiling of a league. */
const WIDGETS_PER_ADDRESS = 60;

/** Only the websites of the league may put its widget into a frame. On any doubt nobody may: the script then shows nothing. */
async function widget(request: NextRequest) {
    const closed = (status: number) => new NextResponse(null, { status, headers: { "Content-Security-Policy": frameAncestors([]), "Cache-Control": "no-store" } });
    const id = WIDGET.exec(request.nextUrl.pathname)?.[1];
    if (!id) return closed(404);
    if (!consumeRateLimit(`widget:${clientIpFromHeaders(request.headers)}`, WIDGETS_PER_ADDRESS, 60_000).allowed) return closed(429);
    try {
        const sites = await privateLeagueRepository.widgetSites(id);
        if (!sites.length) return closed(404);
        if (!consumeRateLimit(`widget:${id}`, WIDGETS_PER_MINUTE, 60_000).allowed) return closed(503);
        const response = NextResponse.next();
        response.headers.set("Content-Security-Policy", frameAncestors(sites));
        return response;
    } catch (err) {
        logError("proxy.widget", err, { leagueId: id });
        return closed(503);
    }
}

export const config = {
    matcher: ["/dashboard", "/leagues", "/scoreboard", "/bets", "/competition/:path*", "/match/:path*", "/league/:path*", "/nhl/:path*", "/channels/:path*", "/widget/:path*"],
};
