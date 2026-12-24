import { NextResponse, type NextRequest } from "next/server";
import { NEXT_PATH_HEADER } from "@/app/lib/auth/nextPath";

/** Tells the protected layout which page was asked for, so that sign-in can lead back to it. */
export function proxy(request: NextRequest) {
    const { pathname, searchParams } = request.nextUrl;
    const query = new URLSearchParams(searchParams);
    query.delete("_rsc"); // added by the Next.js router
    const headers = new Headers(request.headers);
    headers.set(NEXT_PATH_HEADER, query.size ? `${pathname}?${query}` : pathname);
    return NextResponse.next({ request: { headers } });
}

export const config = {
    matcher: ["/dashboard", "/leagues", "/scoreboard", "/bets", "/competition/:path*", "/match/:path*", "/league/:path*", "/nhl/:path*", "/channels/:path*"],
};
