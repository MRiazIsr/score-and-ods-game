import { expect, test } from "bun:test";
import { isSessionCurrent } from "./sessionVersion";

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
