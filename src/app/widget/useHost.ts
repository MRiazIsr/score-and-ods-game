import { type RefObject, useEffect, useState } from "react";

// The other side of public/widget.js.

const SOURCE = "pickthescore";
const KEY = /^[\w-]{43}$/;
/** A busy page can take seconds to answer, and without the answer its player would be lost. One without our script never does. */
const WAIT_MS = 10_000;

export interface Host {
    /** Says who the player is. Made here, before the server knows it. */
    key: string;
    /** Lets the website remember the key. Before the first save, or a lost answer would lose the player. */
    keep: () => void;
}

function newKey(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace("=", "");
}

/** The page around the frame: gives the key it remembers. Null until it has answered. */
export function useHost(): Host | null {
    const [host, setHost] = useState<Host | null>(null);

    useEffect(() => {
        const found = (key: string, origin?: string) => {
            clearTimeout(timer);
            removeEventListener("message", onMessage);
            setHost({ key, keep: () => { if (origin) parent.postMessage({ source: SOURCE, type: "save", key }, origin); } });
        };
        // Any page may be the parent: the browser lets only the websites of the league have this frame.
        const onMessage = ({ source, origin, data }: MessageEvent) => {
            if (source !== parent || source === window || data?.source !== SOURCE || data.type !== "key") return;
            found(KEY.test(data.key) ? data.key : newKey(), origin);
        };
        const timer = setTimeout(() => found(newKey()), parent === window ? 0 : WAIT_MS);
        addEventListener("message", onMessage);
        parent.postMessage({ source: SOURCE, type: "ready" }, "*");
        return () => {
            clearTimeout(timer);
            removeEventListener("message", onMessage);
        };
    }, []);

    return host;
}

/** Keeps the frame as high as this element. */
export function useFrameHeight(content: RefObject<HTMLElement | null>): void {
    useEffect(() => {
        const element = content.current!;
        const observer = new ResizeObserver(() => parent.postMessage({ source: SOURCE, type: "height", height: element.offsetHeight }, "*"));
        observer.observe(element);
        return () => observer.disconnect();
    }, [content]);
}
