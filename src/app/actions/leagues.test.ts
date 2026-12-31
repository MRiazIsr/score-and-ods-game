import { beforeEach, expect, mock, test } from "bun:test";
import { kept } from "@/app/server/services/tableCache";

let session: unknown;
const create = mock(async (..._args: unknown[]) => ({ id: "l1" }));
const removeLeague = mock(async (..._args: unknown[]): Promise<string[] | null> => ["a.webp", "b.webp"]);
const removePicture = mock(async (_key: string) => {});
const rename = mock(async (..._args: unknown[]) => true);
const setTournaments = mock(async (..._args: unknown[]) => true);
const setWidgetSites = mock(async (..._args: unknown[]) => true);
const setRules = mock(async (..._args: unknown[]) => true);
const setGameMode = mock(async (..._args: unknown[]) => true);
const selectGames = mock(async (..._args: unknown[]) => true);
const setPublic = mock(async (..._args: unknown[]) => true);
const joinPublic = mock(async (..._args: unknown[]): Promise<unknown> => ({ ok: true, leagueId: "l1" }));
const join = mock(async (..._args: unknown[]): Promise<unknown> => ({ ok: true, leagueId: "l1" }));
const ban = mock(async (..._args: unknown[]) => true);
const unban = mock(async (..._args: unknown[]) => true);
const revalidatePath = mock(() => {});
const redirect = mock((path: string) => {
    throw new Error(`redirect ${path}`);
});
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/privateLeagueRepository", () => ({ privateLeagueRepository: { create, setTournaments, delete: removeLeague, rename, setPublic, setRules, setGameMode, selectGames, joinPublic, join, ban, unban, setWidgetSites } }));
mock.module("@/app/server/services/pictureStorage", () => ({ removePicture }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
mock.module("next/cache", () => ({ revalidatePath }));
mock.module("next/navigation", () => ({ redirect }));
const { createLeague, deleteLeague, setLeagueTournaments, renameLeague, setLeagueRules, setLeagueGameMode, selectLeagueGames, setLeaguePublic, joinPublicLeague, joinLeague, banLeagueMember, unbanLeagueMember, setWidgetSites: saveSites, switchWidgetOff } = await import("./leagues");

const ID = "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11";
const submit = (...codes: string[]) => {
    const form = new FormData();
    form.set("name", "Friday");
    codes.forEach((c) => form.append("tournaments", c));
    return createLeague({}, form);
};

beforeEach(() => {
    session = { isLoggedIn: true, user: { userId: "u1" } };
    create.mockClear();
    setTournaments.mockClear();
    rename.mockClear();
    setPublic.mockClear();
    setRules.mockClear();
    setGameMode.mockClear();
    selectGames.mockClear();
    setWidgetSites.mockClear();
    joinPublic.mockClear();
    ban.mockClear();
    unban.mockClear();
    revalidatePath.mockClear();
    removePicture.mockClear();
});

test("a new league gets the ticked tournaments", async () => {
    await expect(submit("NHL", "PL")).rejects.toThrow("redirect /league/l1");
    expect(create).toHaveBeenCalledWith("u1", "Friday", ["PL", "NHL"], false);
});

test("a league is public only when that was ticked, and an error keeps the tick", async () => {
    const form = new FormData();
    form.set("name", "Friday");
    form.set("public", "on");
    expect(await createLeague({}, form)).toEqual({ message: "tournaments", name: "Friday", tournaments: [], isPublic: true });
    form.set("tournaments", "PL");
    await expect(createLeague({}, form)).rejects.toThrow("redirect /league/l1");
    expect(create).toHaveBeenCalledWith("u1", "Friday", ["PL"], true);
});

test("a new or a deleted league drops the preloaded lists before the redirect", async () => {
    await expect(submit("PL")).rejects.toThrow("redirect /league/l1");
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    await expect(deleteLeague(ID)).rejects.toThrow("redirect /leagues");
    expect(revalidatePath).toHaveBeenCalledTimes(2);
});

test("a league without a known tournament is not created, and the form keeps what was typed", async () => {
    expect(await submit()).toEqual({ message: "tournaments", name: "Friday", tournaments: [], isPublic: false });
    expect(await submit("BL1")).toEqual({ message: "tournaments", name: "Friday", tournaments: [], isPublic: false });
    expect(create).not.toHaveBeenCalled();
});

test("a wrong name keeps the ticked tournaments", async () => {
    const form = new FormData();
    form.set("name", " ");
    form.append("tournaments", "NHL");
    expect(await createLeague({}, form)).toEqual({ nameError: "name", name: " ", tournaments: ["NHL"], isPublic: false });
});

test("the owner changes the tournaments", async () => {
    expect(await setLeagueTournaments(ID, ["CL", "x"])).toBeNull();
    expect(setTournaments).toHaveBeenCalledWith(ID, "u1", ["CL"]);
});

test("changing to nothing, or by somebody else, is refused", async () => {
    expect(await setLeagueTournaments(ID, [])).toEqual({ message: "tournaments" });
    expect(await setLeagueTournaments(ID, "PL" as never)).toEqual({ message: "tournaments" });
    expect(setTournaments).not.toHaveBeenCalled();
    setTournaments.mockImplementationOnce(async () => false);
    expect(await setLeagueTournaments(ID, ["PL"])).toEqual({ message: "notAllowed" });
    session = { isLoggedIn: false };
    await expect(setLeagueTournaments(ID, ["PL"])).rejects.toThrow("redirect /login");
});

test("the owner sets own points or goes back to ours, nobody else", async () => {
    const points = { exact: 5, goalDiff: 3, outcome: 1 };
    expect(await setLeagueRules(ID, { ...points, name: "x", module: "y" } as never)).toBeNull();
    expect(setRules).toHaveBeenLastCalledWith(ID, "u1", { module: "own", ...points });
    expect(await setLeagueRules(ID, null)).toBeNull();
    expect(setRules).toHaveBeenLastCalledWith(ID, "u1", null);
    setRules.mockClear();
    for (const bad of [{ ...points, exact: NaN }, { ...points, outcome: 4 }, { exact: 5 }, "own", [1]]) expect(await setLeagueRules(ID, bad as never)).toEqual({ message: "rules" });
    expect(setRules).not.toHaveBeenCalled();
    setRules.mockImplementationOnce(async () => false);
    expect(await setLeagueRules(ID, points)).toEqual({ message: "notAllowed" });
});

test("the owner chooses the games of the league, with Telegram or without it", async () => {
    expect(await setLeagueGameMode(ID, "SELECTED")).toBeNull();
    expect(setGameMode).toHaveBeenCalledWith(ID, "u1", "SELECTED", expect.any(Date));
    expect(await selectLeagueGames(ID, [2026020602, -538])).toBeNull();
    expect(selectGames).toHaveBeenCalledWith(ID, "u1", [2026020602, -538], expect.any(Date));
    expect(revalidatePath).toHaveBeenCalledTimes(2);
    setGameMode.mockImplementationOnce(async () => false);
    selectGames.mockImplementationOnce(async () => false);
    expect(await setLeagueGameMode(ID, "ALL")).toEqual({ message: "notAllowed" });
    expect(await selectLeagueGames(ID, [1])).toEqual({ message: "notAllowed" });
});

test("a bad choice of games is refused", async () => {
    expect(await setLeagueGameMode(ID, "SOME" as never)).toEqual({ message: "notAllowed" });
    for (const ids of [["1"], [1.5], [-3e9], [3e9], "1", Array(401).fill(1)]) expect(await selectLeagueGames(ID, ids as never)).toEqual({ message: "notAllowed" });
    expect(setGameMode).not.toHaveBeenCalled();
    expect(selectGames).not.toHaveBeenCalled();
});

test("a deleted league takes its pictures along, a refused deletion does not", async () => {
    await expect(deleteLeague(ID)).rejects.toThrow("redirect /leagues");
    expect(removePicture.mock.calls.map(([key]) => key)).toEqual(["a.webp", "b.webp"]);
    removePicture.mockClear();
    removeLeague.mockImplementationOnce(async () => null);
    expect(await deleteLeague(ID)).toEqual({ message: "notAllowed" });
    expect(removePicture).not.toHaveBeenCalled();
});

test("the owner renames the league, and the name is cleaned like a new one", async () => {
    expect(await renameLeague(ID, "  Saturday   football\u202e ")).toBeNull();
    expect(rename).toHaveBeenCalledWith(ID, "u1", "Saturday football");
});

test("a wrong name, or somebody else's league, is refused", async () => {
    for (const name of ["", "x", "a".repeat(41), "...", null as never, {} as never]) expect(await renameLeague(ID, name)).toEqual({ message: "name" });
    expect(rename).not.toHaveBeenCalled();
    rename.mockImplementationOnce(async () => false);
    expect(await renameLeague(ID, "Saturday")).toEqual({ message: "notAllowed" });
});

test("the owner opens and closes the league, nobody else", async () => {
    expect(await setLeaguePublic(ID, true)).toBeNull();
    expect(await setLeaguePublic(ID, "false" as never)).toBeNull();
    expect(setPublic.mock.calls).toEqual([[ID, "u1", true], [ID, "u1", false]]);
    setPublic.mockImplementationOnce(async () => false);
    expect(await setLeaguePublic(ID, true)).toEqual({ message: "notAllowed" });
});

test("a player joins a public league, and a closed one says no without a word about a link", async () => {
    await expect(joinPublicLeague(ID)).rejects.toThrow("redirect /league/l1");
    expect(joinPublic).toHaveBeenCalledWith(ID, "u1");
    joinPublic.mockImplementationOnce(async () => ({ ok: false, reason: "notFound" }));
    expect(await joinPublicLeague(ID)).toEqual({ message: "notAllowed" });
    joinPublic.mockImplementationOnce(async () => ({ ok: false, reason: "full" }));
    expect(await joinPublicLeague(ID)).toEqual({ message: "full" });
    joinPublic.mockClear();
    expect(await joinPublicLeague("x")).toEqual({ message: "notAllowed" });
    session = { isLoggedIn: false };
    await expect(joinPublicLeague(ID)).rejects.toThrow("redirect /login");
    expect(joinPublic).not.toHaveBeenCalled();
});

test.each([["ban", banLeagueMember, ban], ["unban", unbanLeagueMember, unban]] as const)("%s: for the owner only, and the page is read again", async (_name, action, change) => {
    const PLAYER = "7a2d2d2f-8a57-4a39-9a55-0d6d2c3c1a22";
    expect(await action(ID, PLAYER)).toBeNull();
    expect(change).toHaveBeenCalledWith(ID, "u1", PLAYER);
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    change.mockImplementationOnce(async () => false);
    expect(await action(ID, PLAYER)).toEqual({ message: "notAllowed" });
    change.mockClear();
    expect(await action(ID, "x")).toEqual({ message: "notAllowed" });
    session = { isLoggedIn: false };
    await expect(action(ID, PLAYER)).rejects.toThrow("redirect /login");
    expect(change).not.toHaveBeenCalled();
});

test("a banned player is told so, by the link and by the button", async () => {
    const banned = async () => ({ ok: false, reason: "banned" });
    join.mockImplementationOnce(banned);
    expect(await joinLeague("abcdefghjk")).toEqual({ message: "banned" });
    joinPublic.mockImplementationOnce(banned);
    expect(await joinPublicLeague(ID)).toEqual({ message: "banned" });
});

test("the widget is switched on with websites, and off with a button of its own", async () => {
    for (const [raw, message] of [["localhost", "site"], [" ", "site"], ["a.com b.com c.com d.com e.com f.com", "tooManySites"]]) {
        expect(await saveSites(ID, raw)).toEqual({ message });
    }
    expect(setWidgetSites).not.toHaveBeenCalled();
    expect(await saveSites(ID, "https://www.a.com/x\nb.com")).toBeNull();
    expect(setWidgetSites).toHaveBeenLastCalledWith(ID, "u1", ["a.com", "b.com"]);
    expect(await switchWidgetOff(ID)).toBeNull();
    expect(setWidgetSites).toHaveBeenLastCalledWith(ID, "u1", []);
    setWidgetSites.mockResolvedValueOnce(false);
    expect(await saveSites(ID, "a.com")).toEqual({ message: "notAllowed" });
});

test("the kept table is read again once somebody joins, or the tournaments, the rules or the choice of games change", async () => {
    const load = mock(async () => null);
    const read = (id: string) => kept(id, "season", new Date(), load);
    for (const [id, change] of [["l1", () => joinLeague("code")], ["l1", () => joinPublicLeague(ID)], [ID, () => setLeagueTournaments(ID, ["CL"])], [ID, () => setLeagueRules(ID, null)], [ID, () => setLeagueGameMode(ID, "ALL")], [ID, () => selectLeagueGames(ID, [])]] as const) {
        await read(id);
        load.mockClear();
        await change().catch(() => {}); // joining redirects
        await read(id);
        expect(load).toHaveBeenCalledTimes(1);
    }
});
