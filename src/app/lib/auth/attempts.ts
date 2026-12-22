import { headers } from "next/headers";
import { UNKNOWN_IP, clientIpFromHeaders, consumeRateLimit } from "@/app/lib/rateLimit";

/**
 * Meter one credential attempt against the caller's IP.
 *
 * Server actions get no Request object, so the incoming headers come from
 * next/headers instead. Keys are namespaced per action: a burned sign-in budget
 * must not lock a visitor out of sign-up, or vice versa.
 *
 * When no forwarded header is present the derived IP is a single shared constant —
 * every header-less caller lands in one bucket, so a handful of attempts would lock
 * out everyone else in that state (all of `next dev`, and production too if a request
 * ever reaches the container without passing through Caddy). Fall back to the submitted
 * username there: it still caps guessing against any one account, without letting one
 * visitor spend another's budget. Someone able to strip headers can already forge them,
 * so this trades no real protection away.
 */
export async function allowAuthAttempt(
    action: "signIn" | "signUp" | "forgot" | "reset",
    limit: number,
    windowMs: number,
    subject: string,
): Promise<boolean> {
    const requestHeaders = await headers();
    const ip = clientIpFromHeaders(requestHeaders);
    const scope = ip === UNKNOWN_IP ? `user:${subject.trim().toLowerCase() || UNKNOWN_IP}` : ip;
    return consumeRateLimit(`auth:${action}:${scope}`, limit, windowMs).allowed;
}
