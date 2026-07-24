/**
 * Dependency-free fixed-window rate limiter.
 *
 * Scope is deliberately in-memory: the app ships as a single Next.js container,
 * so one process sees every request. Consequences to keep in mind — counters
 * reset on every deploy/restart, and they do NOT span replicas, so the moment we
 * scale horizontally this needs to move to Redis (or Cloudflare's own limiter).
 *
 * Because the key is derived from client-supplied headers (see `clientIpFromHeaders`),
 * the number of distinct keys is attacker-influenced. The map is therefore hard-capped
 * as well as swept: a rotating-key flood evicts other entries instead of growing memory
 * without bound.
 */

interface WindowState {
    /** Hits consumed in the current window. */
    count: number;
    /** Epoch ms at which the window expires and the count restarts. */
    resetAt: number;
}

const windows = new Map<string, WindowState>();

/** Sweep expired entries once the map grows past this, so keys can't accumulate forever. */
const SWEEP_THRESHOLD = 1000;

/**
 * Minimum gap between sweeps. Without it the O(n) sweep runs on every request once the
 * map is past the threshold, which turns a key-rotation flood into CPU amplification.
 */
const SWEEP_MIN_INTERVAL_MS = 1000;

/**
 * Hard cap on tracked keys. Reaching it evicts the entries closest to expiry — they are
 * the ones whose counters were about to be dropped anyway. Worst case memory is roughly
 * MAX_TRACKED_KEYS * (MAX_KEY_LENGTH + state), i.e. low single-digit MB.
 */
const MAX_TRACKED_KEYS = 10_000;

/** Entries removed per eviction, so we don't re-sort on every subsequent insert. */
const EVICTION_BATCH = 1000;

/**
 * Used when no forwarded header is present (direct/local calls, `next dev`, tests).
 *
 * Exported because it is a shared bucket, and callers must decide what that means for
 * them: keying credential attempts on it alone would let one visitor exhaust the budget
 * for every other header-less caller.
 */
export const UNKNOWN_IP = "unknown";

/**
 * Upper bound on a derived IP string. A forged header can carry kilobytes; the longest
 * real value we care about is an IPv6 address (45 chars).
 */
const MAX_IP_LENGTH = 64;

let lastSweepAt = 0;

export interface RateLimitResult {
    allowed: boolean;
    /** Seconds until the current window resets — suitable for a `Retry-After` header. */
    retryAfterSeconds: number;
}

function sweepExpired(now: number): void {
    lastSweepAt = now;
    for (const [key, state] of windows) {
        if (state.resetAt <= now) {
            windows.delete(key);
        }
    }
}

/** Drop the `count` entries nearest expiry, to make room under the hard cap. */
function evictNearestExpiry(count: number): void {
    const byExpiry = [...windows.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    const limit = Math.min(count, byExpiry.length);
    for (let i = 0; i < limit; i += 1) {
        windows.delete(byExpiry[i][0]);
    }
}

/**
 * Consume one hit for `key`. Returns whether the caller is under `limit` hits
 * per `windowMs`, plus how long until the window resets.
 */
export function consumeRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();

    if (windows.size > SWEEP_THRESHOLD && now - lastSweepAt >= SWEEP_MIN_INTERVAL_MS) {
        sweepExpired(now);
    }

    const current = windows.get(key);
    if (!current || current.resetAt <= now) {
        // Only a genuinely new key grows the map; a stale one is reused in place.
        if (!current && windows.size >= MAX_TRACKED_KEYS) {
            sweepExpired(now);
            if (windows.size >= MAX_TRACKED_KEYS) {
                evictNearestExpiry(EVICTION_BATCH);
            }
        }
        windows.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSeconds: Math.ceil(windowMs / 1000) };
    }

    current.count += 1;
    return {
        allowed: current.count <= limit,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
}

/**
 * Derive the client IP from proxy headers.
 *
 * THREAT MODEL — kept deliberately in sync with `src/app/lib/oauth/url.ts`:
 * the app is served through the host-level Caddy on :8080, and :8080 is reachable from
 * the internet. Cloudflare is the *intended* path in front of it, not the only one, and
 * Caddy appends to `x-forwarded-for` rather than replacing it. So these headers are
 * trustworthy only for requests that actually came through Cloudflare → Caddy.
 *
 * Precedence reflects that: `cf-connecting-ip` first (Cloudflare sets it and strips any
 * client-supplied copy, so it is correct for every request that took the intended path),
 * then `x-forwarded-for`, then `x-real-ip`.
 *
 * Be honest about the limit: a request sent straight to :8080 can forge all three, so
 * this ordering does not make the key unforgeable — it only means the key is right for
 * legitimate traffic. The definitive fix is refusing non-Cloudflare traffic on :8080 at
 * the firewall (Hetzner Cloud Firewall + ufw). Until then the hard cap in this module is
 * what keeps a rotating-key flood from growing memory without bound.
 */
export function clientIpFromHeaders(headers: Headers): string {
    const cfConnectingIp = headers.get("cf-connecting-ip")?.trim();
    if (cfConnectingIp) return clampIp(cfConnectingIp);

    const forwardedFor = headers.get("x-forwarded-for");
    if (forwardedFor) {
        const first = forwardedFor.split(",")[0].trim();
        if (first) return clampIp(first);
    }

    const realIp = headers.get("x-real-ip")?.trim();
    if (realIp) return clampIp(realIp);

    return UNKNOWN_IP;
}

function clampIp(value: string): string {
    return value.length > MAX_IP_LENGTH ? value.slice(0, MAX_IP_LENGTH) : value;
}

/** Convenience wrapper over `clientIpFromHeaders` for Route Handlers. */
export function clientIpOf(request: Request): string {
    return clientIpFromHeaders(request.headers);
}
