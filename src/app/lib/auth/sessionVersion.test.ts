import { expect, test } from "bun:test";
import type { User } from "@prisma/client";
import type { SessionData } from "./types";
import { isSessionCurrent, refreshSession } from "./sessionVersion";

const user = { isBanned: false, sessionVersion: 0 };

test("a cookie from before session versions stays valid", () => {
    expect(isSessionCurrent(user, undefined)).toBe(true);
    expect(isSessionCurrent(user, 0)).toBe(true);
});

test("raising the version signs out every older session", () => {
    expect(isSessionCurrent({ ...user, sessionVersion: 1 }, undefined)).toBe(false);
    expect(isSessionCurrent({ ...user, sessionVersion: 1 }, 0)).toBe(false);
    expect(isSessionCurrent({ ...user, sessionVersion: 1 }, 1)).toBe(true);
});

test("a banned or deleted user has no session", () => {
    expect(isSessionCurrent({ ...user, isBanned: true }, 0)).toBe(false);
    expect(isSessionCurrent(null, 0)).toBe(false);
});

const row = { ...user, id: "u1", username: "mark", tag: null, email: "mark@x.com", isAdmin: false, usernameChosenAt: new Date() } as User;
const cookie = (): SessionData => ({
    isLoggedIn: true,
    sessionVersion: 0,
    user: { userId: "u1", userName: "mark_3f2a", tag: null, email: "mark@x.com", isAdmin: false },
});

test("a username chosen on another device shows up here", () => {
    const session = cookie();
    expect(refreshSession(session, row)).toBe(true);
    expect(session.user.userName).toBe("mark");
    expect(session.needsUsername).toBe(false);
});

test("a player without a chosen username is marked", () => {
    const session = cookie();
    refreshSession(session, { ...row, usernameChosenAt: null });
    expect(session.needsUsername).toBe(true);
});

test("an ended session is not refreshed", () => {
    const session = cookie();
    expect(refreshSession(session, { ...row, sessionVersion: 1 })).toBe(false);
    expect(session.user.userName).toBe("mark_3f2a");
});
