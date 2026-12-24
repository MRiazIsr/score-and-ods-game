import { beforeEach, expect, mock, test } from "bun:test";

let session: unknown;
const create = mock(async (..._args: unknown[]) => ({ id: "l1" }));
const removeLeague = mock(async (..._args: unknown[]): Promise<string[] | null> => ["a.webp", "b.webp"]);
const removePicture = mock(async (_key: string) => {});
const rename = mock(async (..._args: unknown[]) => true);
const setTournaments = mock(async (..._args: unknown[]) => true);
const revalidatePath = mock(() => {});
const redirect = mock((path: string) => {
    throw new Error(`redirect ${path}`);
});
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/privateLeagueRepository", () => ({ privateLeagueRepository: { create, setTournaments, delete: removeLeague, rename } }));
mock.module("@/app/server/services/pictureStorage", () => ({ removePicture }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
mock.module("next/cache", () => ({ revalidatePath }));
mock.module("next/navigation", () => ({ redirect }));
const { createLeague, deleteLeague, setLeagueTournaments, renameLeague } = await import("./leagues");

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
    revalidatePath.mockClear();
    removePicture.mockClear();
});

test("a new league gets the ticked tournaments", async () => {
    await expect(submit("NHL", "PL")).rejects.toThrow("redirect /league/l1");
    expect(create).toHaveBeenCalledWith("u1", "Friday", ["PL", "NHL"]);
});

test("a new or a deleted league drops the preloaded lists before the redirect", async () => {
    await expect(submit("PL")).rejects.toThrow("redirect /league/l1");
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    await expect(deleteLeague(ID)).rejects.toThrow("redirect /leagues");
    expect(revalidatePath).toHaveBeenCalledTimes(2);
});

test("a league without a known tournament is not created, and the form keeps what was typed", async () => {
    expect(await submit()).toEqual({ message: "tournaments", name: "Friday", tournaments: [] });
    expect(await submit("BL1")).toEqual({ message: "tournaments", name: "Friday", tournaments: [] });
    expect(create).not.toHaveBeenCalled();
});

test("a wrong name keeps the ticked tournaments", async () => {
    const form = new FormData();
    form.set("name", " ");
    form.append("tournaments", "NHL");
    expect(await createLeague({}, form)).toEqual({ nameError: "name", name: " ", tournaments: ["NHL"] });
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
