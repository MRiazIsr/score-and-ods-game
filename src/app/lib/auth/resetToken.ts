import { createHmac, timingSafeEqual } from "crypto";
import { getRequiredEnv } from "@/app/lib/helpers/envHeplper";

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

interface Account {
    id: string;
    email: string | null;
    passwordHash: string | null;
}

const hmac = (parts: (string | number | null)[]) =>
    createHmac("sha256", getRequiredEnv("SESSION_PASSWORD")).update(JSON.stringify(parts)).digest("base64url");

/**
 * Identifies the password a session was opened with, without revealing anything about it.
 * A session whose fingerprint no longer matches the account is closed (see getSession).
 */
export const passwordFingerprint = (passwordHash: string | null): string =>
    hmac(["session", passwordHash]).slice(0, 16);

const signature = (user: Account, expiresAt: number) =>
    hmac(["password-reset", user.id, expiresAt, user.email, user.passwordHash]);

/**
 * A link needs no table: the signature covers the current password hash, so setting
 * a new password makes this link, and any other one sent before, invalid.
 */
export function createResetToken(user: Account, now = Date.now()): string {
    const expiresAt = now + RESET_TOKEN_TTL_MS;
    return `${user.id}.${expiresAt}.${signature(user, expiresAt)}`;
}

/** The account id a token claims to be for. Not proof of anything until `isResetTokenValid`. */
export function resetTokenUserId(token: string): string | null {
    const id = token.split(".")[0];
    return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

export function isResetTokenValid(token: string, user: Account, now = Date.now()): boolean {
    const [id, expiresText, given, ...rest] = token.split(".");
    const expiresAt = Number(expiresText);
    if (rest.length > 0 || !given || id !== user.id || !(expiresAt > now)) return false;
    const expected = Buffer.from(signature(user, expiresAt));
    const actual = Buffer.from(given);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}
