import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { NEXT_PARAM, safeNextPath, withNext } from "@/app/lib/auth/nextPath";
import { NEXT_COOKIE, STATE_COOKIE, buildAuthUrl, getGoogleConfig } from "@/app/lib/oauth/google";
import { buildAppUrl } from "@/app/lib/oauth/url";

const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600, // 10 minutes
} as const;

export async function GET(request: NextRequest) {
    const next = safeNextPath(request.nextUrl.searchParams.get(NEXT_PARAM));

    const config = getGoogleConfig();
    if (!config) {
        const url = buildAppUrl(request, withNext("/login", next));
        url.searchParams.set("error", "oauth_not_configured");
        return NextResponse.redirect(url);
    }

    const state = randomBytes(16).toString("hex");
    const response = NextResponse.redirect(buildAuthUrl(config, state));
    response.cookies.set(STATE_COOKIE, state, COOKIE_OPTIONS);
    response.cookies.set(NEXT_COOKIE, next, COOKIE_OPTIONS);
    return response;
}
