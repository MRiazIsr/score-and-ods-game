import { beforeEach, expect, mock, test } from "bun:test";

const save = mock(async (..._args: unknown[]) => "saved");
let signedIn = true;
mock.module("@/app/actions/auth", () => ({
    getSession: async () => (signedIn ? { isLoggedIn: true, user: { userId: "u1" } } : { isLoggedIn: false }),
}));
mock.module("@/app/server/db/repositories/nhlRepository", () => ({ nhlRepository: { savePrediction: save } }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const { saveNhlPick } = await import("./nhl");

function submit(homeScore: string, awayScore: string, gameId = "2026020602") {
    const form = new FormData();
    Object.entries({ gameId, homeScore, awayScore }).forEach(([k, v]) => form.set(k, v));
    return saveNhlPick(undefined, form);
}

beforeEach(() => {
    signedIn = true;
    save.mockClear();
});

test("a signed-out player is refused", async () => {
    signedIn = false;
    expect(await submit("1", "0")).toEqual({ success: false, message: "signIn" });
    expect(save).not.toHaveBeenCalled();
});

test.each([["", "1"], ["1", "100"], ["-1", "1"], ["1.5", "1"], ["abc", "1"]])("score %p : %p is refused", async (home, away) => {
    expect(await submit(home, away)).toEqual({ success: false, message: "invalid" });
    expect(save).not.toHaveBeenCalled();
});

test.each(["", "abc", "1.5", "99999999999"])("game id %p is refused", async (id) => {
    expect(await submit("1", "0", id)).toEqual({ success: false, message: "invalid" });
    expect(save).not.toHaveBeenCalled();
});

test("scores from 0 to 99 are saved for the player of the session", async () => {
    expect(await submit("0", "99")).toEqual({ success: true, message: "saved" });
    expect(save).toHaveBeenCalledWith("u1", 2026020602, 0, 99);
});

test("a late pick gets its own message, any other failure a generic one", async () => {
    save.mockImplementationOnce(async () => "closed");
    expect(await submit("1", "0")).toEqual({ success: false, message: "started" });
    save.mockImplementationOnce(async () => "unknown");
    expect(await submit("1", "0")).toEqual({ success: false, message: "failed" });
    save.mockImplementationOnce(async () => {
        throw new Error("connect ECONNREFUSED 10.0.0.1");
    });
    expect(await submit("1", "0")).toEqual({ success: false, message: "failed" });
});
