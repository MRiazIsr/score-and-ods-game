import { expect, test } from "bun:test";
import { cleanLeagueName } from "./leagueName";

test.each([
    ["  Наши   пацаны ", "Наши пацаны"],
    ["Office\nLeague", "Office League"],
    ["⚽🏆", "⚽🏆"],
    ["ab\u202Ecd", "abcd"],
    ["x".repeat(40), "x".repeat(40)],
])("keeps %j as %j", (raw, name) => expect(cleanLeagueName(raw)).toBe(name));

test.each(["", " a ", "x".repeat(41), "\u202E\u202E\u202E", "\u200B\u200B\u200B", "---"])("refuses %j", (raw) =>
    expect(cleanLeagueName(raw)).toBeNull(),
);
