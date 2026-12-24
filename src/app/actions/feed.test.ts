import { beforeEach, expect, mock, test } from "bun:test";

const show = mock(async (..._args: unknown[]) => {});
const favorite = mock(async (..._args: unknown[]) => true);
let signedIn = true;
mock.module("@/app/actions/auth", () => ({
    getSession: async () => (signedIn ? { isLoggedIn: true, user: { userId: "u1" } } : { isLoggedIn: false }),
}));
mock.module("@/app/server/db/repositories/feedRepository", () => ({ feedRepository: { showTournament: show, setFavorite: favorite } }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const { showTournament, setFavoriteTeam } = await import("./feed");

beforeEach(() => {
    signedIn = true;
    show.mockClear();
    favorite.mockClear();
});

test("a signed-out player is refused", async () => {
    signedIn = false;
    expect(await showTournament("PL", false)).toEqual({ ok: false });
    expect(await setFavoriteTeam("football", 1, true)).toEqual({ ok: false });
    expect(show).not.toHaveBeenCalled();
    expect(favorite).not.toHaveBeenCalled();
});

test.each([["NBA", true], ["", true], ["PL", "yes"], [null, true]])("tournament %p, shown %p is refused", async (code, shown) => {
    expect(await showTournament(code as string, shown as boolean)).toEqual({ ok: false });
    expect(show).not.toHaveBeenCalled();
});

test.each([["chess", 1], ["football", 1.5], ["football", -1], ["football", 99999999999], ["football", "1"]])("team %p %p is refused", async (sport, id) => {
    expect(await setFavoriteTeam(sport, id as number, true)).toEqual({ ok: false });
    expect(favorite).not.toHaveBeenCalled();
});

test("a choice is saved for the player of the session", async () => {
    expect(await showTournament("NHL", false)).toEqual({ ok: true });
    expect(show).toHaveBeenCalledWith("u1", "NHL", false);
    expect(await setFavoriteTeam("hockey", 6, true)).toEqual({ ok: true });
    expect(favorite).toHaveBeenCalledWith("u1", "hockey", 6, true);
});

test("an unknown team and a broken database are both a refusal", async () => {
    favorite.mockImplementationOnce(async () => false);
    expect(await setFavoriteTeam("hockey", 6, true)).toEqual({ ok: false });
    show.mockImplementationOnce(async () => {
        throw new Error("connect ECONNREFUSED");
    });
    expect(await showTournament("NHL", false)).toEqual({ ok: false });
});
