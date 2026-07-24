import { NextResponse } from "next/server";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { clientIpOf, consumeRateLimit } from "@/app/lib/rateLimit";

const USERNAME_REGEX = /^[a-z0-9_]+$/;

/** The signup form polls this per keystroke (debounced 400ms), so keep the window generous. */
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

/**
 * Answers the username question only. Usernames are public identifiers, so it is
 * safe to say whether one is taken. Email addresses are not: answering would let
 * anyone check a breach list against our userbase, so an email query is rejected
 * outright rather than answered (truthfully or otherwise). Email uniqueness is
 * enforced on submit by AuthService.createUser.
 */
export async function GET(request: Request) {
    const rate = consumeRateLimit(
        `check-availability:${clientIpOf(request)}`,
        RATE_LIMIT,
        RATE_WINDOW_MS,
    );
    if (!rate.allowed) {
        return NextResponse.json(
            { error: "Too many requests." },
            { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
        );
    }

    const url = new URL(request.url);

    if (url.searchParams.has("email")) {
        return NextResponse.json(
            { error: "Email availability cannot be checked." },
            { status: 400 },
        );
    }

    const username = url.searchParams.get("username")?.trim().toLowerCase() ?? "";
    if (!username) {
        return NextResponse.json({ error: "Provide username." }, { status: 400 });
    }

    if (username.length < 2 || username.length > 32 || !USERNAME_REGEX.test(username)) {
        return NextResponse.json({ field: "username", available: false, reason: "format" });
    }

    const taken = await userRepository.existsByUsername(username);
    return NextResponse.json({ field: "username", available: !taken });
}
