export const MAX_SITES = 5;

/** With a letter in the last part, so an IP address is none. It goes into a header, so nothing else may get through. */
const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;

function hostOf(raw: string): string | null {
    try {
        const { protocol, hostname, port, username } = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
        const host = hostname.replace(/^www\./, "");
        return /^https?:$/.test(protocol) && !port && !username && HOST.test(host) ? host : null;
    } catch {
        return null;
    }
}

/** The hosts an owner typed, each once and without "www.", or why they cannot be saved. */
export function readSites(raw: string): string[] | "site" | "tooManySites" {
    const hosts = raw.split(/[\s,]+/).filter(Boolean).map(hostOf);
    if (hosts.includes(null)) return "site";
    const sites = [...new Set(hosts as string[])];
    return sites.length > MAX_SITES ? "tooManySites" : sites;
}

/** The Content-Security-Policy of the widget's page. */
export function frameAncestors(sites: string[]): string {
    const hosts = sites.flatMap((site) => [`https://${site}`, `https://www.${site}`]);
    // A page on this computer, to look at the widget while working on it.
    if (process.env.NODE_ENV === "development") hosts.push("http://localhost:*");
    return `frame-ancestors ${hosts.join(" ") || "'none'"}`;
}
