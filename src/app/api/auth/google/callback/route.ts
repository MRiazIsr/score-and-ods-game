import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath, withNext } from "@/app/lib/auth/nextPath";
import { openSession } from "@/app/lib/auth/openSession";
import { NEXT_COOKIE, STATE_COOKIE, exchangeCode, fetchProfile, getGoogleConfig } from "@/app/lib/oauth/google";
import { buildAppUrl } from "@/app/lib/oauth/url";
import { logError } from "@/app/lib/errors";
import { AuthService } from "@/app/server/services/auth/AuthService";

export async function GET(request: NextRequest) {
    const code = request.nextUrl.searchParams.get("code");
    const stateParam = request.nextUrl.searchParams.get("state");
    const cookieState = request.cookies.get(STATE_COOKIE)?.value;
    const next = safeNextPath(request.cookies.get(NEXT_COOKIE)?.value);

    /** Leave the round trip: both helper cookies have done their work. */
    const finish = (url: URL) => {
        const response = NextResponse.redirect(url);
        response.cookies.delete(STATE_COOKIE);
        response.cookies.delete(NEXT_COOKIE);
        return response;
    };
    const failure = (reason: string) => {
        const url = buildAppUrl(request, withNext("/login", next));
        url.searchParams.set("error", reason);
        return finish(url);
    };

    const config = getGoogleConfig();
    if (!config) return failure("oauth_not_configured");

    if (request.nextUrl.searchParams.get("error") === "access_denied") return failure("oauth_cancelled");

    if (!code || !stateParam || !cookieState || stateParam !== cookieState) {
        return failure("oauth_state_mismatch");
    }

    try {
        const { accessToken } = await exchangeCode(config, code);
        const profile = await fetchProfile(accessToken);

        if (profile.email && !profile.emailVerified) {
            return failure("oauth_email_unverified");
        }

        const authService = new AuthService();
        const signedIn = await authService.signInWithGoogle({
            googleId: profile.sub,
            email: profile.email,
            emailVerified: profile.emailVerified,
            usernameHint: profile.email ? profile.email.split("@")[0] : profile.name ?? "user",
        });

        await openSession(signedIn);

        return finish(buildAppUrl(request, next));
    } catch (err) {
        logError("api/auth/google/callback", err);
        return failure("oauth_failed");
    }
}
