import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import argon2 from "argon2";
import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { PasswordResetService } from "./PasswordResetService";

const savedOrigin = process.env.APP_ORIGIN;
process.env.APP_ORIGIN = "https://pickthescore.app";
const consoleError = spyOn(console, "error").mockImplementation(() => {});
afterAll(() => {
    if (savedOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = savedOrigin;
    consoleError.mockRestore();
});

const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");
const mark = { id: "u1", username: "mark", email: "mark@x.com", tag: null, isAdmin: false, isBanned: false } as User;

let rows: Array<{ userId: string; tokenHash: string; expiresAt: Date; createdAt: Date }>;
let dayCount: number | null;
const consume = mock(async (tokenHash: string, _passwordHash: string): Promise<User | null> =>
    rows.some((r) => r.tokenHash === tokenHash) ? { ...mark, sessionVersion: 1 } : null,
);
const tokens = {
    countSince: async (since: Date, userId?: string) =>
        !userId && dayCount !== null
            ? dayCount
            : rows.filter((r) => r.createdAt >= since && (!userId || r.userId === userId)).length,
    issue: async (userId: string, tokenHash: string, expiresAt: Date) => {
        rows.push({ userId, tokenHash, expiresAt, createdAt: new Date() });
    },
    isUsable: async (tokenHash: string) => rows.some((r) => r.tokenHash === tokenHash),
    consume,
};
const users: Record<string, User> = {
    "mark@x.com": mark,
    "banned@x.com": { ...mark, id: "u2", email: "banned@x.com", isBanned: true },
};
const sendMail = mock(async (_mail: { to: string; subject: string; text: string; html: string }) => {});
const service = new PasswordResetService({ tokens, sendMail, findByEmail: async (email) => users[email] ?? null });
const render = (url: string) => ({ subject: "Reset", text: url, html: url });
const logged = () => Bun.inspect(consoleError.mock.calls);

beforeEach(() => {
    rows = [];
    dayCount = null;
    sendMail.mockReset().mockResolvedValue(undefined);
    consume.mockClear();
    consoleError.mockClear();
});

test("a known account gets one link; only the hash of its token is stored", async () => {
    await service.request("mark@x.com", render);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe("mark@x.com");
    expect(mail.text).toStartWith("https://pickthescore.app/reset-password?token=");

    const token = new URL(mail.text).searchParams.get("token")!;
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(sha256(token));
    const lifetime = rows[0].expiresAt.getTime() - Date.now();
    expect(lifetime).toBeGreaterThan(59 * 60_000);
    expect(lifetime).toBeLessThanOrEqual(60 * 60_000);
});

test("unknown and banned accounts: no mail, no token, no error", async () => {
    await service.request("nobody@x.com", render);
    await service.request("banned@x.com", render);
    expect(sendMail).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
    expect(consoleError).not.toHaveBeenCalled();
});

test("at most 3 links per account per hour", async () => {
    for (let i = 0; i < 4; i++) await service.request("mark@x.com", render);
    expect(sendMail).toHaveBeenCalledTimes(3);
});

test("at most 90 links per day for the whole site", async () => {
    dayCount = 89;
    await service.request("mark@x.com", render);
    expect(sendMail).toHaveBeenCalledTimes(1);
    dayCount = 90;
    await service.request("mark@x.com", render);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledTimes(1);
});

test("a failed mail is logged without the link and does not throw", async () => {
    sendMail.mockRejectedValueOnce(new Error("Resend answered 500"));
    await service.request("mark@x.com", render);
    expect(logged()).toContain("Resend answered 500");
    expect(logged()).not.toContain("token=");
    expect(logged()).not.toContain(rows[0].tokenHash);
});

test("a working link sets the password and returns the raised session version", async () => {
    await service.request("mark@x.com", render);
    const token = new URL(sendMail.mock.calls[0][0].text).searchParams.get("token")!;
    expect(await service.isUsable(token)).toBe(true);
    const signedIn = await service.reset(token, "N3w-passw0rd");
    expect(signedIn).toMatchObject({ sessionVersion: 1, sessionUser: { userId: "u1" } });
    expect(await argon2.verify(consume.mock.calls[0][1], "N3w-passw0rd")).toBe(true);
});

test("an unusable link sets nothing and costs no password hashing", async () => {
    const hash = spyOn(argon2, "hash");
    expect(await service.isUsable("wrong")).toBe(false);
    expect(await service.reset("wrong", "N3w-passw0rd")).toBeNull();
    expect(hash).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    hash.mockRestore();
});
