import { beforeEach, expect, mock, test } from "bun:test";

const ID = "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11";
let session: unknown;
let user = 0;
let configured = true;
const isOwner = mock(async () => true);
const setPicture = mock(async (..._args: unknown[]): Promise<{ replaced: string | null } | null> => ({ replaced: "old.webp" }));
const putPicture = mock(async (_webp: Buffer, _prefix?: string) => "new.webp");
const removePicture = mock(async (_key: string) => {});
const toLeaguePicture = mock(async (): Promise<Buffer | null> => Buffer.from("webp"));
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/privateLeagueRepository", () => ({ privateLeagueRepository: { isOwner, setPicture } }));
mock.module("@/app/server/services/pictureStorage", () => ({ isPictureStorageConfigured: () => configured, putPicture, removePicture }));
mock.module("@/app/server/services/leaguePicture", () => ({ toLeaguePicture }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const { DELETE, POST } = await import("./route");

const call = async (method: typeof POST, { id = ID, kind = "avatar", body = "file" as BodyInit, length = "4" as string | null } = {}) => {
    const headers = length === null ? undefined : { "Content-Length": length };
    const request = new Request("http://localhost/x", { method: "POST", body, headers });
    const response = await method(request, { params: Promise.resolve({ id, kind }) });
    return [response.status, ((await response.json()) as { error?: string }).error];
};
const nothingHappened = () => {
    expect(putPicture).not.toHaveBeenCalled();
    expect(setPicture).not.toHaveBeenCalled();
};

beforeEach(() => {
    session = { isLoggedIn: true, user: { userId: `u${++user}` } }; // the hourly limit is per player
    configured = true;
    for (const m of [isOwner, setPicture, putPicture, removePicture, toLeaguePicture]) m.mockClear();
});

test("the owner replaces a picture, and the old file goes away", async () => {
    expect(await call(POST, { kind: "banner" })).toEqual([200, undefined]);
    expect(setPicture).toHaveBeenCalledWith(ID, `u${user}`, "banner", "new.webp");
    expect(removePicture.mock.calls).toEqual([["old.webp"]]);
});

test("the owner removes a picture", async () => {
    expect(await call(DELETE)).toEqual([200, undefined]);
    expect(setPicture).toHaveBeenCalledWith(ID, `u${user}`, "avatar", null);
    expect(removePicture.mock.calls).toEqual([["old.webp"]]);
    expect(putPicture).not.toHaveBeenCalled();
});

test("the picture of a prize is only stored, under the name of its league: the form saves it with the prizes", async () => {
    const response = await POST(new Request("http://localhost/x", { method: "POST", body: "file" }), { params: Promise.resolve({ id: ID, kind: "prize" }) });
    expect([response.status, await response.json()]).toEqual([200, { key: "new.webp" }]);
    expect(putPicture.mock.calls[0][1]).toBe(`${ID}_`);
    expect(await call(DELETE, { kind: "prize" })).toEqual([404, "notAllowed"]);
    expect(setPicture).not.toHaveBeenCalled();
    expect(removePicture).not.toHaveBeenCalled();
});

test("a visitor and a player without a username are refused", async () => {
    session = { isLoggedIn: false };
    expect(await call(POST)).toEqual([401, "notAllowed"]);
    session = { isLoggedIn: true, needsUsername: true, user: { userId: "u" } };
    expect(await call(DELETE)).toEqual([401, "notAllowed"]);
    nothingHappened();
});

test("somebody else's league is refused before the file is processed", async () => {
    isOwner.mockImplementationOnce(async () => false);
    expect(await call(POST)).toEqual([403, "notAllowed"]);
    expect(toLeaguePicture).not.toHaveBeenCalled();
    nothingHappened();
});

test("a wrong address, a missing storage", async () => {
    expect((await call(POST, { id: "1" }))[0]).toBe(404);
    expect((await call(POST, { kind: "toString" }))[0]).toBe(404);
    configured = false;
    expect(await call(POST)).toEqual([503, "failed"]);
    nothingHappened();
});

test("a file over 5 MB is refused, also when its size is missing or a lie", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    expect(await call(POST, { length: String(big.length) })).toEqual([413, "pictureSize"]);
    expect(await call(POST, { length: null, body: big })).toEqual([413, "pictureSize"]);
    expect(await call(POST, { length: "4", body: big })).toEqual([413, "pictureSize"]);
    expect(toLeaguePicture).not.toHaveBeenCalled();
    nothingHappened();
});

test("a file that is not a picture is refused", async () => {
    toLeaguePicture.mockImplementationOnce(async () => null);
    expect(await call(POST)).toEqual([415, "pictureType"]);
    nothingHappened();
});

test("when the storage fails the old picture stays", async () => {
    putPicture.mockImplementationOnce(async () => {
        throw new Error("503");
    });
    expect(await call(POST)).toEqual([500, "failed"]);
    expect(setPicture).not.toHaveBeenCalled();
    expect(removePicture).not.toHaveBeenCalled();
});

test("a file is not left behind when the league cannot take it", async () => {
    setPicture.mockImplementationOnce(async () => null);
    expect(await call(POST)).toEqual([403, "notAllowed"]);
    setPicture.mockImplementationOnce(async () => {
        throw new Error("database");
    });
    expect(await call(POST)).toEqual([500, "failed"]);
    expect(removePicture.mock.calls).toEqual([["new.webp"], ["new.webp"]]);
});

test("20 uploads an hour for one player", async () => {
    for (let i = 0; i < 20; i++) expect((await call(POST))[0]).toBe(200);
    expect(await call(POST)).toEqual([429, "tooManyPictures"]);
});
