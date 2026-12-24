import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { isPictureStorageConfigured, putPicture, readPicture, removePicture } from "./pictureStorage";

const ENV = {
    HETZNER_OBJECT_STORAGE_ENDPOINT: "https://fsn1.your-objectstorage.com",
    HETZNER_OBJECT_STORAGE_ACCESS_KEY: "ACCESS",
    HETZNER_OBJECT_STORAGE_SECRET_KEY: "TOP-SECRET",
    HETZNER_OBJECT_STORAGE_BUCKET_AVATARS: "pics",
    HETZNER_OBJECT_STORAGE_REGION: "fsn1",
};
const before = { ...process.env };
const realFetch = globalThis.fetch;
let log: ReturnType<typeof spyOn>;
let sent: Request[];
const answer = (response: () => Response | Promise<Response>) => {
    // Next.js wraps fetch, and out of a Request it makes a stream without a length, which S3 may refuse.
    globalThis.fetch = mock(async (url: string, init: RequestInit) => {
        expect(url).toBeString();
        sent.push(new Request(url, init));
        return response();
    }) as unknown as typeof fetch;
};

beforeEach(() => {
    Object.assign(process.env, ENV);
    sent = [];
    log = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
    process.env = { ...before };
    globalThis.fetch = realFetch;
    log.mockRestore();
});

test("needs every setting", () => {
    expect(isPictureStorageConfigured()).toBe(true);
    for (const name of Object.keys(ENV)) {
        process.env[name] = "";
        expect(isPictureStorageConfigured()).toBe(false);
        Object.assign(process.env, ENV);
    }
});

test("stores under a new random name, signed, at the address of the bucket", async () => {
    answer(() => new Response(null, { status: 200 }));
    const [a, b] = [await putPicture(Buffer.from("one")), await putPicture(Buffer.from("two"))];
    expect(a).toMatch(/^[0-9a-f-]{36}\.webp$/);
    expect(a).not.toBe(b);
    expect([sent[0].method, sent[0].url]).toEqual(["PUT", `https://pics.fsn1.your-objectstorage.com/${a}`]);
    expect(sent[0].headers.get("content-type")).toBe("image/webp");
    expect(sent[0].headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=ACCESS\/\d{8}\/fsn1\/s3\/aws4_request/);
    expect(await sent[0].text()).toBe("one");
});

test("a refused upload is an error without the secret", async () => {
    answer(() => new Response("<Error/>", { status: 403 }));
    const error = await putPicture(Buffer.from("x")).catch((e: Error) => e);
    expect(String(error)).toContain("403");
    expect(String(error)).not.toContain("SECRET");
});

test("an upload without an answer leaves no file behind", async () => {
    let calls = 0;
    answer(() => (calls++ === 0 ? Promise.reject(new Error("timeout")) : new Response(null, { status: 204 })));
    await expect(putPicture(Buffer.from("x"))).rejects.toThrow("timeout");
    expect(sent.map((r) => r.method)).toEqual(["PUT", "DELETE"]);
    expect(sent[1].url).toBe(sent[0].url);
});

test("reads a picture, null when there is none, an error when the storage fails", async () => {
    answer(() => new Response("bytes"));
    expect(Buffer.from((await readPicture("k.webp"))!).toString()).toBe("bytes");
    answer(() => new Response(null, { status: 404 }));
    expect(await readPicture("k.webp")).toBeNull();
    answer(() => new Response(null, { status: 503 }));
    await expect(readPicture("k.webp")).rejects.toThrow("503");
});

test("removing never throws, and logs a failure", async () => {
    answer(() => new Response(null, { status: 204 }));
    await removePicture("k.webp");
    expect([sent[0].method, log.mock.calls.length]).toEqual(["DELETE", 0]);
    answer(() => Promise.reject(new Error("no network")));
    await removePicture("k.webp");
    expect(log).toHaveBeenCalledTimes(1);
});
