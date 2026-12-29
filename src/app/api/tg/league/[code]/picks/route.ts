import { z } from "zod";
import { readJson } from "@/app/api/readJson";
import { savePicks } from "@/app/server/modules/telegram/play";
import { asPlayer, json } from "../guard";

const score = z.number().int().min(0).max(99);
const bodySchema = z.object({
    picks: z.array(z.object({ gameId: z.number().int().min(-2_147_483_647).max(2_147_483_647), home: score, away: score }))
        .min(1)
        .max(50)
        .refine((picks) => new Set(picks.map((p) => p.gameId)).size === picks.length),
});

export async function PUT(request: Request, { params }: { params: Promise<{ code: string }> }) {
    return asPlayer(request, params, async ({ league, user, account }) => {
        const body = bodySchema.safeParse(await readJson(request));
        if (!body.success) return json({ error: "invalid" }, 400);
        return json({ results: await savePicks(league, user, account, body.data.picks) });
    });
}
