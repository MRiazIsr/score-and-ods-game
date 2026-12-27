import { beforeEach, expect, mock, spyOn, test } from "bun:test";

const readPicture = mock(async (_key: string): Promise<ArrayBuffer | null> => new TextEncoder().encode("bytes").buffer as ArrayBuffer);
mock.module("@/app/server/services/pictureStorage", () => ({ readPicture }));
const { GET } = await import("./route");

const KEY = "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11.webp";
const get = (key: string) => GET(new Request("http://localhost/x"), { params: Promise.resolve({ key }) });

beforeEach(() => readPicture.mockClear());

test("serves a picture that may be cached", async () => {
    const res = await get(KEY);
    expect([res.status, res.headers.get("content-type"), await res.text()]).toEqual([200, "image/webp", "bytes"]);
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
    expect((await get(`${KEY.replace(".webp", "")}_${KEY}`)).status).toBe(200); // of a prize
});

test("asks the storage only for names we make", async () => {
    for (const key of ["../secret", "a.webp", `${KEY}.png`, KEY.replace(".webp", ""), `x_${KEY}`]) expect((await get(key)).status).toBe(404);
    expect(readPicture).not.toHaveBeenCalled();
});

test("a missing picture and a broken storage are not cached", async () => {
    const log = spyOn(console, "error").mockImplementation(() => {});
    readPicture.mockImplementationOnce(async () => null);
    const missing = await get(KEY);
    readPicture.mockImplementationOnce(async () => {
        throw new Error("503");
    });
    const broken = await get(KEY);
    expect([missing.status, broken.status]).toEqual([404, 502]);
    expect([missing, broken].map((r) => r.headers.get("cache-control"))).toEqual(["no-store", "no-store"]);
    log.mockRestore();
});
