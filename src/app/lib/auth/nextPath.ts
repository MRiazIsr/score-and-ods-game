/** Query parameter and form field with the page to open after sign-in. */
export const NEXT_PARAM = "next";
/** Request header set by the middleware: a server layout cannot read the requested path. */
export const NEXT_PATH_HEADER = "x-next-path";

const DEFAULT_PATH = "/dashboard";
const MAX_LENGTH = 512;
const BASE = "https://site.invalid";

/**
 * Path and query of a page of this site, or the dashboard. The value comes from the URL, so it
 * can be anything. It is parsed the way a browser does it, because a look at the text misses
 * "/<TAB>/evil.com". The parsed path is checked too: "/.//evil.com" becomes "//evil.com".
 */
export function safeNextPath(next: string | null | undefined): string {
    if (!next?.startsWith("/") || next.length > MAX_LENGTH) return DEFAULT_PATH;
    let url: URL;
    try {
        url = new URL(next, BASE);
    } catch {
        return DEFAULT_PATH;
    }
    if (url.origin !== BASE || url.pathname.startsWith("//")) return DEFAULT_PATH;
    return url.pathname + url.search;
}

/** `path` with the page to return to; the dashboard is the default and is left out. */
export function withNext(path: string, next: string): string {
    return next === DEFAULT_PATH ? path : `${path}?${new URLSearchParams({ [NEXT_PARAM]: next })}`;
}
