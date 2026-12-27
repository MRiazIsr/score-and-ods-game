import { beforeEach, expect, mock, test } from "bun:test";

const ID = "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11";
let session: unknown;
let user = 0;
let configured = true;
const isOwner = mock(async () => true);
const setLook = mock(async (..._args: unknown[]): Promise<{ replaced: string[] } | null> => ({ replaced: [] }));
let stored = 0;
const putPicture = mock(async () => `new${++stored}.webp`);
const removePicture = mock(async (_key: string) => {});
const toLeaguePicture = mock(async (_file: Buffer, _kind: string): Promise<Buffer | null> => Buffer.from("webp"));
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/privateLeagueRepository", () => ({ privateLeagueRepository: { isOwner, setLook } }));
mock.module("@/app/server/services/pictureStorage", () => ({ isPictureStorageConfigured: () => configured, putPicture, removePicture }));
mock.module("@/app/server/services/leaguePicture", () => ({ toLeaguePicture }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const { DELETE, POST } = await import("./route");

const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const answer = async (response: Response) => [response.status, ((await response.json()) as { error?: string }).error];
const colors = { background: "#0B1D33", accent: "#e4002b" };
const saved = { background: "#0b1d33", accent: "#e4002b", button: null };

const send = async (fields: Record<string, string | Blob> = colors, id = ID) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return answer(await POST(new Request("http://localhost/x", { method: "POST", body }), params(id)));
};
const reset = async () => answer(await DELETE(new Request("http://localhost/x", { method: "DELETE" }), params()));
const file = (size = 4) => new Blob([new Uint8Array(size)], { type: "image/png" });
const nothingHappened = () => {
    expect(putPicture).not.toHaveBeenCalled();
    expect(setLook).not.toHaveBeenCalled();
};

beforeEach(() => {
    session = { isLoggedIn: true, user: { userId: `look${++user}` } }; // the hourly limit is per player
    configured = true;
    stored = 0;
    for (const m of [isOwner, setLook, putPicture, removePicture, toLeaguePicture]) m.mockClear();
});

test("the colors are saved, and need no picture storage", async () => {
    configured = false;
    expect(await send({ ...colors, button: "#FFD100" })).toEqual([200, undefined]);
    expect(setLook).toHaveBeenCalledWith(ID, `look${user}`, { ...saved, button: "#ffd100" }, {});
});

test("only #rrggbb is a color", async () => {
    for (const bad of ["red", "#fff", "#12345g", "#1234567", "url(x)", ""]) {
        expect((await send({ ...colors, background: bad }))[0]).toBe(400);
        expect((await send({ ...colors, accent: bad }))[0]).toBe(400);
        if (bad) expect((await send({ ...colors, button: bad }))[0]).toBe(400);
    }
    expect((await send({ accent: "#000000" }))[0]).toBe(400);
    nothingHappened();
});

test("both pictures go in with the colors, and the old files go away", async () => {
    setLook.mockImplementationOnce(async () => ({ replaced: ["old1.webp", "old2.webp"] }));
    expect(await send({ ...colors, picture: file(), banner: file() })).toEqual([200, undefined]);
    expect(toLeaguePicture.mock.calls.map((call) => call[1])).toEqual(["background", "banner"]);
    expect(setLook).toHaveBeenCalledWith(ID, `look${user}`, saved, { background: "new1.webp", banner: "new2.webp" });
    expect(removePicture.mock.calls).toEqual([["old1.webp"], ["old2.webp"]]);
});

test("the background picture can be taken away", async () => {
    expect((await send({ ...colors, removePicture: "1" }))[0]).toBe(200);
    expect(setLook).toHaveBeenCalledWith(ID, `look${user}`, saved, { background: null });
});

test("back to the usual look", async () => {
    setLook.mockImplementationOnce(async () => ({ replaced: ["old.webp"] }));
    expect(await reset()).toEqual([200, undefined]);
    expect(setLook).toHaveBeenCalledWith(ID, `look${user}`, null);
    expect(removePicture.mock.calls).toEqual([["old.webp"]]);
});

test("only the owner changes the look", async () => {
    session = { isLoggedIn: false };
    expect(await send()).toEqual([401, "notAllowed"]);
    expect(await reset()).toEqual([401, "notAllowed"]);
    nothingHappened();

    session = { isLoggedIn: true, user: { userId: `look${++user}` } };
    isOwner.mockImplementationOnce(async () => false);
    expect(await send({ ...colors, picture: file() })).toEqual([403, "notAllowed"]);
    expect(toLeaguePicture).not.toHaveBeenCalled();
    nothingHappened();

    setLook.mockImplementationOnce(async () => null);
    expect(await reset()).toEqual([403, "notAllowed"]);
    expect((await send(colors, "1"))[0]).toBe(404);
});

test("a picture over 5 MB, a wrong file or no storage changes nothing", async () => {
    expect(await send({ ...colors, picture: file(5 * 1024 * 1024 + 1) })).toEqual([413, "pictureSize"]);
    expect(await send({ ...colors, picture: file(11 * 1024 * 1024) })).toEqual([413, "pictureSize"]);
    toLeaguePicture.mockImplementationOnce(async () => Buffer.from("webp")).mockImplementationOnce(async () => null);
    expect(await send({ ...colors, picture: file(), banner: file() })).toEqual([415, "pictureType"]);
    configured = false;
    expect(await send({ ...colors, picture: file() })).toEqual([503, "failed"]);
    nothingHappened();
});

test("when the second upload or the database fails, no file is left behind", async () => {
    putPicture.mockImplementationOnce(async () => "first.webp").mockImplementationOnce(async () => {
        throw new Error("503");
    });
    expect(await send({ ...colors, picture: file(), banner: file() })).toEqual([500, "failed"]);
    expect(setLook).not.toHaveBeenCalled();
    expect(removePicture.mock.calls).toEqual([["first.webp"]]);

    removePicture.mockClear();
    setLook.mockImplementationOnce(async () => {
        throw new Error("database");
    });
    expect(await send({ ...colors, picture: file() })).toEqual([500, "failed"]);
    expect(removePicture.mock.calls).toEqual([["new1.webp"]]);
});

test("pictures count towards the 20 uploads an hour", async () => {
    for (let i = 0; i < 10; i++) expect((await send({ ...colors, picture: file(), banner: file() }))[0]).toBe(200);
    expect(await send({ ...colors, picture: file() })).toEqual([429, "tooManyPictures"]);
    expect((await send())[0]).toBe(200);
});
