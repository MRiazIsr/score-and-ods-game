import { getOptionalEnv } from "@/app/lib/helpers/envHeplper";

/**
 * Build an absolute app URL for use in OAuth redirects.
 *
 * `request.url` in a Next.js Route Handler reflects the container's bind address
 * (HOSTNAME=0.0.0.0:3000 in our Dockerfile). Behind a reverse proxy (Caddy → Cloudflare)
 * we must reconstruct the public-facing URL from forwarded headers — otherwise
 * we'd redirect users to `https://0.0.0.0:3000/...`.
 *
 * THREAT MODEL — kept deliberately in sync with `src/app/lib/rateLimit.ts`:
 * the app is served through the host-level Caddy on :443, whose site accepts connections
 * from Cloudflare ranges only. `Host`, `x-forwarded-host` and `x-forwarded-proto` are
 * trustworthy only while that rule holds. We therefore never redirect to a host we did not
 * configure: the resolved host must equal `APP_ORIGIN`'s host (plus loopback outside
 * production, so `next dev` and container-local calls still redirect to themselves).
 * Anything else falls back to `APP_ORIGIN` instead of sending the user off-site with
 * their OAuth state.
 *
 * Leaving `APP_ORIGIN` unset disables the allowlist and restores the old
 * trust-the-header behaviour. That is a deploy misconfiguration, so in production we
 * say so loudly (once) rather than throw — a hard failure here would take login down
 * on deploy.
 */

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);

/** Anything outside this set in `x-forwarded-proto` is attacker input, not a scheme. */
const ALLOWED_PROTOCOLS = new Set(["http", "https"]);

/** Guards the "allowlist disabled" warning so it is logged once per process. */
let warnedAllowlistDisabled = false;

function isProduction(): boolean {
    return process.env.NODE_ENV === "production";
}

/** `Host` carries an optional `:port` (and brackets around IPv6) — strip both. */
function hostnameOf(host: string): string {
    const lower = host.trim().toLowerCase();
    if (lower.startsWith("[")) {
        const end = lower.indexOf("]");
        return end > 0 ? lower.slice(1, end) : lower.slice(1);
    }
    return lower.split(":")[0];
}

/** The `:port` suffix of a `Host`, or "" when absent. */
function portOf(host: string): string {
    const lower = host.trim().toLowerCase();
    const afterHostname = lower.startsWith("[") ? lower.slice(lower.indexOf("]") + 1) : lower;
    const colon = afterHostname.indexOf(":");
    return colon >= 0 ? afterHostname.slice(colon + 1) : "";
}

/**
 * Loopback `Host` values only, with a numeric (or absent) port — the port is
 * interpolated into a URL string, so a junk value must not reach `new URL`.
 */
function isLoopbackHost(host: string): boolean {
    if (!LOOPBACK_HOSTNAMES.has(hostnameOf(host))) return false;
    const port = portOf(host);
    return port === "" || /^\d{1,5}$/.test(port);
}

/**
 * The configured public origin.
 *
 * "unset" and "invalid" are deliberately distinct: both disable the allowlist, but an
 * operator who set the variable and got the syntax wrong must not be told it is missing.
 * A scheme-less value (`pickthescore.app`) is the likely typo, so we repair it to https
 * rather than silently falling back to trusting request headers over one missing prefix.
 */
type AppOrigin =
    | { kind: "set"; origin: URL }
    | { kind: "unset" }
    | { kind: "invalid"; raw: string };

function appOriginOf(): AppOrigin {
    const raw = getOptionalEnv("APP_ORIGIN");
    if (!raw) return { kind: "unset" };

    const trimmed = raw.trim();
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const origin = new URL(candidate);
        const scheme = origin.protocol.replace(":", "").toLowerCase();
        // `new URL` happily parses `javascript:` and friends — only a real web origin counts.
        if (!ALLOWED_PROTOCOLS.has(scheme) || !origin.host) return { kind: "invalid", raw };
        return { kind: "set", origin };
    } catch {
        return { kind: "invalid", raw };
    }
}

/** The configured public origin, e.g. `https://pickthescore.app`, or null when it is not usable. */
export function publicOrigin(): string | null {
    const appOrigin = appOriginOf();
    return appOrigin.kind === "set" ? appOrigin.origin.origin : null;
}

/**
 * Scheme for the reconstructed URL, constrained to http/https.
 *
 * `x-forwarded-proto` is client-controlled on a direct hit (and may be a comma-separated
 * list when several proxies appended to it), so an unrecognised value is discarded
 * rather than interpolated into the URL.
 */
function derivedProtocol(request: Request, forwardedProto: string | null, forwardedHost: string | null): string {
    const candidate = forwardedProto?.split(",")[0].trim().toLowerCase();
    if (candidate && ALLOWED_PROTOCOLS.has(candidate)) return candidate;

    // A forwarded host without a usable proto means we are behind the proxy: it terminates TLS.
    if (forwardedHost) return "https";

    const fromRequest = new URL(request.url).protocol.replace(":", "").toLowerCase();
    return ALLOWED_PROTOCOLS.has(fromRequest) ? fromRequest : "https";
}

function warnAllowlistDisabledOnce(appOrigin: AppOrigin): void {
    if (warnedAllowlistDisabled || !isProduction()) return;
    warnedAllowlistDisabled = true;
    const cause =
        appOrigin.kind === "invalid"
            ? `APP_ORIGIN is set but not a usable http(s) origin (got: ${appOrigin.raw})`
            : "APP_ORIGIN is not set";
    console.warn(
        `[oauth/url] ${cause} in production: the OAuth redirect allowlist is DISABLED ` +
            "and redirect targets are taken from client-controlled Host/x-forwarded-host headers. " +
            "Set APP_ORIGIN to the public https origin (e.g. https://pickthescore.app).",
    );
}

export function buildAppUrl(request: Request, path: string): URL {
    const forwardedHost = request.headers.get("x-forwarded-host");
    const forwardedProto = request.headers.get("x-forwarded-proto");
    const host = forwardedHost ?? request.headers.get("host");
    const appOrigin = appOriginOf();

    if (appOrigin.kind === "set") {
        const configured = appOrigin.origin;
        // The configured origin itself: use our own config rather than the header echo,
        // so a forged `x-forwarded-proto` cannot downgrade the redirect to http.
        if (host && host.trim().toLowerCase() === configured.host.toLowerCase()) {
            return new URL(path, configured.origin);
        }
        // Loopback stays usable for local dev, but never in production — in production
        // the only legitimate host is APP_ORIGIN's.
        if (host && !isProduction() && isLoopbackHost(host)) {
            return new URL(path, `${derivedProtocol(request, forwardedProto, forwardedHost)}://${host}`);
        }
        // Missing or forged host — redirect to ourselves, not wherever the header points.
        return new URL(path, configured.origin);
    }

    warnAllowlistDisabledOnce(appOrigin);

    if (host) {
        return new URL(path, `${derivedProtocol(request, forwardedProto, forwardedHost)}://${host}`);
    }
    return new URL(path, request.url);
}

/**
 * Absolute URL of a page for links that leave the site, such as emails. Built from
 * APP_ORIGIN only: a link derived from request headers could point to an attacker's host.
 */
export function publicUrl(path: string): URL {
    const appOrigin = appOriginOf();
    if (appOrigin.kind === "set") return new URL(path, appOrigin.origin);
    if (isProduction()) throw new Error("APP_ORIGIN is not set to a usable origin");
    return new URL(path, `http://localhost:${process.env.PORT ?? 3000}`);
}
