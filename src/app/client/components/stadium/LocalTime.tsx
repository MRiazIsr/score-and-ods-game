"use client";

import { useHydrated } from "@/app/client/lib/useHydrated";

interface LocalTimeProps {
    /** Formats the date in the given time zone; `undefined` means the viewer's own. */
    format: (timeZone: string | undefined) => string;
}

/**
 * A date in the viewer's time zone, which the server doesn't know. The server
 * and the first client render both use UTC, so hydration matches; that text only
 * reserves the space and stays hidden until the local time replaces it.
 */
export function LocalTime({ format }: LocalTimeProps) {
    const hydrated = useHydrated();
    return (
        <span style={hydrated ? undefined : { visibility: "hidden" }}>
            {format(hydrated ? undefined : "UTC")}
        </span>
    );
}
