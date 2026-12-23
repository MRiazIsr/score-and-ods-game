"use client";

import { useEffect, useState } from "react";

const USERNAME_REGEX = /^[a-z0-9_]+$/;

export type AvailabilityState = "idle" | "checking" | "available" | "taken" | "format";

/**
 * Live availability check for the username field only. Usernames are public
 * identifiers, so the API can answer truthfully. Email addresses deliberately
 * have no such endpoint (it would leak who is registered), so the email field
 * gets no live verdict — uniqueness is reported on submit instead.
 * `ownUsername` is the player's current one: taken for everybody else, free for them.
 */
export function useUsernameAvailability(value: string, ownUsername?: string): AvailabilityState {
    const username = value.trim().toLowerCase();
    const known = knownState(username, ownUsername);
    /** The last answer of the server, and the username it is about. */
    const [answer, setAnswer] = useState<{ username: string; state: AvailabilityState } | null>(null);

    useEffect(() => {
        if (known) return;
        let current = true;
        const answered = (state: AvailabilityState) => {
            if (current) setAnswer({ username, state });
        };
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/auth/check-availability?${new URLSearchParams({ username })}`);
                // Rate limited (429) or server error: there is no verdict to
                // show, and "taken" would be a lie. Fall back to no hint.
                if (!res.ok) return answered("idle");
                answered((await res.json()).available ? "available" : "taken");
            } catch {
                answered("idle");
            }
        }, 400);

        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [username, known]);

    return known ?? (answer?.username === username ? answer.state : "checking");
}

/** What needs no question to the server; null when it does. */
function knownState(username: string, ownUsername?: string): AvailabilityState | null {
    if (!username) return "idle";
    if (username.length < 2 || username.length > 32 || !USERNAME_REGEX.test(username)) return "format";
    return username === ownUsername ? "available" : null;
}
