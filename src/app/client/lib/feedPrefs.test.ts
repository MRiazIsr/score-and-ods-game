import { expect, test } from "bun:test";
import type { FeedPrefs } from "@/app/server/modules/feed/types";

// feedPrefs.ts reads the session settings through its actions; the Docker build has none when it runs the tests.
process.env.SESSION_PASSWORD ??= "test-only-password-with-32-characters";
process.env.SESSION_COOKIE_NAME ??= "test_session";
const { applyChange } = await import("./feedPrefs");

const prefs: FeedPrefs = { hidden: ["CL"], teams: { football: [1], hockey: [1, 2] } };

test("a tournament is turned off once and on again", () => {
    expect(applyChange(prefs, { tournament: "NHL", shown: false }).hidden).toEqual(["CL", "NHL"]);
    expect(applyChange(prefs, { tournament: "CL", shown: false }).hidden).toEqual(["CL"]);
    expect(applyChange(prefs, { tournament: "CL", shown: true }).hidden).toEqual([]);
});

test("a team changes in its own sport only", () => {
    expect(applyChange(prefs, { sport: "hockey", teamId: 1, favorite: false }).teams).toEqual({ football: [1], hockey: [2] });
    expect(applyChange(prefs, { sport: "football", teamId: 1, favorite: true }).teams).toEqual({ football: [1], hockey: [1, 2] });
});
