import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

export interface TelegramUser { id: number; first_name: string; last_name?: string; username?: string }

const MAX_LENGTH = 8192;
const MAX_AGE_MS = 24 * 3_600_000;
const CLOCK_SKEW_MS = 5 * 60_000;

// int() also refuses what is not a safe integer.
const userSchema = z.object({
    id: z.number().int().positive(),
    first_name: z.string(),
    last_name: z.string().optional(),
    username: z.string().optional(),
});

const invalid = { ok: false, reason: "invalid" } as const;

function parseUser(json: string): TelegramUser | null {
    try {
        return userSchema.safeParse(JSON.parse(json)).data ?? null;
    } catch {
        return null;
    }
}

/** Checks Telegram's signature of the mini app's `initData`. Nothing in it is trusted before that. */
export function verifyInitData(raw: string, token: string, now: Date = new Date()):
    { ok: true; user: TelegramUser } | { ok: false; reason: "invalid" | "expired" } {
    if (raw.length > MAX_LENGTH) return invalid;
    const params = new URLSearchParams(raw);
    const fields = new Map(params);
    if (fields.size !== [...params].length) return invalid;
    const hash = fields.get("hash") ?? "";
    fields.delete("hash");
    if (!/^[0-9a-f]{64}$/.test(hash)) return invalid;

    const data = [...fields.keys()].sort().map((key) => `${key}=${fields.get(key)}`).join("\n");
    const secret = createHmac("sha256", "WebAppData").update(token).digest();
    if (!timingSafeEqual(createHmac("sha256", secret).update(data).digest(), Buffer.from(hash, "hex"))) return invalid;

    const authDate = fields.get("auth_date") ?? "";
    const user = parseUser(fields.get("user") ?? "");
    if (!/^\d{1,12}$/.test(authDate) || !user) return invalid;
    const age = now.getTime() - Number(authDate) * 1000;
    if (age < -CLOCK_SKEW_MS) return invalid;
    return age > MAX_AGE_MS ? { ok: false, reason: "expired" } : { ok: true, user };
}
