"use client";

import { useLinkStatus } from "next/link";

/**
 * Goes into a `relative` link. Shown at once after a click on a page that is not preloaded yet.
 * Not a loading.tsx: on a first visit React holds the page back for 300 ms once that is on screen.
 */
export function PendingBar() {
    const { pending } = useLinkStatus();
    return pending && <span aria-hidden className="absolute inset-x-0 bottom-0 animate-pulse" style={{ height: 2, background: "var(--brand)" }} />;
}
