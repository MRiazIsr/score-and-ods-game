const MAX_BODY_BYTES = 16 * 1024;

/** Null when the body is over the limit or is not JSON. Next.js sets no limit here, and `request.json()` reads it all. */
export async function readJson(request: Request): Promise<unknown> {
    const reader = request.body?.getReader();
    if (!reader) return null;
    try {
        const chunks: Uint8Array[] = [];
        let size = 0;
        for (let part = await reader.read(); !part.done; part = await reader.read()) {
            size += part.value.byteLength;
            if (size > MAX_BODY_BYTES) {
                await reader.cancel();
                return null;
            }
            chunks.push(part.value);
        }
        return JSON.parse(Buffer.concat(chunks).toString());
    } catch {
        return null;
    }
}
