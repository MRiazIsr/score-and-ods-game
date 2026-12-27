import { randomUUID } from "crypto";
import { AwsClient } from "aws4fetch";
import { logError } from "@/app/lib/errors";
import { getOptionalEnv } from "@/app/lib/helpers/envHeplper";

/** A private bucket in Hetzner Object Storage. Null while a setting is missing. */
function settings() {
    const endpoint = getOptionalEnv("HETZNER_OBJECT_STORAGE_ENDPOINT");
    const accessKeyId = getOptionalEnv("HETZNER_OBJECT_STORAGE_ACCESS_KEY");
    const secretAccessKey = getOptionalEnv("HETZNER_OBJECT_STORAGE_SECRET_KEY");
    const bucket = getOptionalEnv("HETZNER_OBJECT_STORAGE_BUCKET_AVATARS");
    const region = getOptionalEnv("HETZNER_OBJECT_STORAGE_REGION");
    return endpoint && accessKeyId && secretAccessKey && bucket && region ? { endpoint, accessKeyId, secretAccessKey, bucket, region } : null;
}

/** Without this, uploading is hidden and leagues show their initials. */
export const isPictureStorageConfigured = (): boolean => settings() !== null;

async function send(method: "GET" | "PUT" | "DELETE", key: string, init: RequestInit = {}): Promise<Response> {
    const s = settings();
    if (!s) throw new Error("The picture storage is not configured");
    const url = new URL(s.endpoint);
    url.hostname = `${s.bucket}.${url.hostname}`; // Hetzner documents only this form
    url.pathname = `/${key}`;
    const client = new AwsClient({ accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey, region: s.region, service: "s3" });
    const { headers } = await client.sign(url, { ...init, method });
    // Not the signed Request itself: Next.js would send its body as a stream without a length, which S3 may refuse.
    return fetch(url.href, { method, headers, body: init.body, signal: AbortSignal.timeout(10_000) });
}

/** Saves under a new name and returns it. A name never gets a second content, so pictures can be cached. */
export async function putPicture(webp: Buffer, prefix = ""): Promise<string> {
    const key = `${prefix}${randomUUID()}.webp`;
    try {
        const res = await send("PUT", key, { body: new Uint8Array(webp), headers: { "Content-Type": "image/webp" } });
        if (!res.ok) throw new Error(`Picture storage answered ${res.status} to PUT`);
    } catch (err) {
        await removePicture(key); // it may be stored although the answer got lost
        throw err;
    }
    return key;
}

export async function readPicture(key: string): Promise<ArrayBuffer | null> {
    const res = await send("GET", key);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Picture storage answered ${res.status} to GET`);
    return res.arrayBuffer();
}

/** Never throws: a file left behind must not fail what the player did. */
export async function removePicture(key: string): Promise<void> {
    try {
        const res = await send("DELETE", key);
        if (!res.ok && res.status !== 404) throw new Error(`Picture storage answered ${res.status} to DELETE`);
    } catch (err) {
        logError("pictureStorage.removePicture", err, { key });
    }
}
