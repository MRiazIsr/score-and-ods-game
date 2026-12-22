import { afterAll, beforeAll, expect, test } from "bun:test";
import { createResetToken, isResetTokenValid, passwordFingerprint, RESET_TOKEN_TTL_MS, resetTokenUserId } from "./resetToken";

const saved = process.env.SESSION_PASSWORD;
beforeAll(() => { process.env.SESSION_PASSWORD = "test-only-session-password-0123456789"; });
afterAll(() => {
    if (saved === undefined) delete process.env.SESSION_PASSWORD;
    else process.env.SESSION_PASSWORD = saved;
});

const user = { id: "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11", email: "a@example.com", passwordHash: "old" };
const now = 1_800_000_000_000;

test("a fresh token is valid for its account only", () => {
    const token = createResetToken(user, now);
    expect(resetTokenUserId(token)).toBe(user.id);
    expect(isResetTokenValid(token, user, now)).toBe(true);
    expect(isResetTokenValid(token, { ...user, id: "7f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11" }, now)).toBe(false);
});

test("a token dies with the password or email it was made for", () => {
    const token = createResetToken(user, now);
    expect(isResetTokenValid(token, { ...user, passwordHash: "new" }, now)).toBe(false);
    expect(isResetTokenValid(token, { ...user, email: "b@example.com" }, now)).toBe(false);
});

test("a token expires, and its expiry cannot be extended", () => {
    const token = createResetToken(user, now);
    const later = now + RESET_TOKEN_TTL_MS;
    expect(isResetTokenValid(token, user, later)).toBe(false);
    const [id, , signature] = token.split(".");
    expect(isResetTokenValid(`${id}.${later + 1000}.${signature}`, user, later)).toBe(false);
});

test("garbage is rejected", () => {
    for (const bad of ["", "x", "a.b.c", `${user.id}`, `${user.id}.NaN.x`, `${createResetToken(user, now)}.x`]) {
        expect(isResetTokenValid(bad, user, now)).toBe(false);
    }
    expect(resetTokenUserId("'; drop table users;--.1.x")).toBeNull();
});

test("the fingerprint follows the password, and works for accounts without one", () => {
    expect(passwordFingerprint("a")).toBe(passwordFingerprint("a"));
    expect(passwordFingerprint("a")).not.toBe(passwordFingerprint("b"));
    expect(passwordFingerprint(null)).not.toBe(passwordFingerprint("a"));
});
