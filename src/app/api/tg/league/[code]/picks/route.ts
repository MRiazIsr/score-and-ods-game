import { z } from "zod";
import { savePicks } from "@/app/server/services/channelPlay";
import { asPlayer, json } from "../guard";

const score = z.number().int().min(0).max(99);
const bodySchema = z.object({
    picks: z.array(z.object({ gameId: z.number().int().positive().max(2_147_483_647), home: score, away: score }))
        .min(1)
        .max(50)
        .refine((picks) => new Set(picks.map((p) => p.gameId)).size === picks.length),
});

const MAX_BODY_BYTES = 16 * 1024;

/** Null when the body is over the limit or is not JSON. Next.js sets no limit here, and `request.json()` reads it all. */
async function readJson(request: Request): Promise<unknown> {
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

export async function PUT(request: Request, { params }: { params: Promise<{ code: string }> }) {
    return asPlayer(request, params, async ({ league, user, account }) => {
        const body = bodySchema.safeParse(await readJson(request));
        if (!body.success) return json({ error: "invalid" }, 400);
        return json({ results: await savePicks(league, user, account, body.data.picks) });
    });
}
