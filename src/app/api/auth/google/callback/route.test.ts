import { afterAll, beforeAll, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { NEXT_COOKIE, STATE_COOKIE } from "@/app/lib/oauth/google";

const env = {
    GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", GOOGLE_REDIRECT_URI: "http://localhost:3000/api/auth/google/callback",
    // Read when the route is imported; the build runs the tests without them.
    SESSION_PASSWORD: "a-password-for-tests-of-32-characters", SESSION_COOKIE_NAME: "test_session",
};
const before = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
beforeAll(() => void Object.assign(process.env, env));
afterAll(() => {
    for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    }
});

const back = async (query: string, state = "s1") => {
    const { GET } = await import("./route");
    const response = await GET(
        new NextRequest(`http://localhost:3000/api/auth/google/callback?${query}`, {
            headers: { host: "localhost:3000", cookie: `${STATE_COOKIE}=${state}; ${NEXT_COOKIE}=%2Fleagues` },
        }),
    );
    const url = new URL(response.headers.get("location")!);
    return { path: url.pathname, error: url.searchParams.get("error"), next: url.searchParams.get("next") };
};

test("a sign-in cancelled at Google is not called an expired one", async () => {
    expect(await back("error=access_denied&state=s1")).toEqual({ path: "/login", error: "oauth_cancelled", next: "/leagues" });
});

test("a foreign state is still refused", async () => {
    expect((await back("code=c&state=other")).error).toBe("oauth_state_mismatch");
});
