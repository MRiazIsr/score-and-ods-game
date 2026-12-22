"use client";

import { useEffect, useRef, useState } from "react";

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
    const [state, setState] = useState<AvailabilityState>("idle");
    const seq = useRef(0);

    useEffect(() => {
        const trimmed = value.trim().toLowerCase();
        if (!trimmed) {
            setState("idle");
            return;
        }

        if (trimmed.length < 2 || trimmed.length > 32 || !USERNAME_REGEX.test(trimmed)) {
            setState("format");
            return;
        }

        if (trimmed === ownUsername) {
            setState("available");
            return;
        }

        setState("checking");
        const id = ++seq.current;
        const t = setTimeout(async () => {
            try {
                const params = new URLSearchParams({ username: trimmed });
                const res = await fetch(`/api/auth/check-availability?${params}`);
                if (id !== seq.current) return;
                if (!res.ok) {
                    // Rate limited (429) or server error: there is no verdict to
                    // show, and "taken" would be a lie. Fall back to no hint.
                    setState("idle");
                    return;
                }
                const json = await res.json();
                if (id !== seq.current) return;
                setState(json.available ? "available" : "taken");
            } catch {
                if (id !== seq.current) return;
                setState("idle");
            }
        }, 400);

        return () => clearTimeout(t);
    }, [value, ownUsername]);

    return state;
}
