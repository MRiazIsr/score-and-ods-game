import { z } from "zod";
import { readJson } from "@/app/api/readJson";
import { clientIpOf, consumeRateLimit } from "@/app/lib/rateLimit";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { saveWidgetPicks } from "@/app/server/services/widgetPlay";
import { asVisitor, json, type Params } from "../guard";
import { NewPlayer } from "../player";

const NEW_PLAYERS_PER_HOUR = 60;
const HOUR_MS = 3_600_000;
const MAX_ID = 2_147_483_647;

const score = z.number().int().min(0).max(99);
const Body = z.object({
    picks: z.array(z.object({ gameId: z.number().int().min(-MAX_ID).max(MAX_ID), home: score, away: score }))
        .min(1)
        .max(50)
        .refine((picks) => new Set(picks.map((p) => p.gameId)).size === picks.length),
    player: NewPlayer.optional(),
});

const REFUSED = { taken: 409, tooMany: 429, invalid: 400 } as const;

/** Saves the picks, and with the first ones the player. */
export async function PUT(request: Request, params: Params) {
    return asVisitor(request, params, async ({ league, player, keyHash }) => {
        const body = Body.safeParse(await readJson(request));
        if (!body.success) return json({ error: "invalid" }, 400);
        const { picks, player: entered } = body.data;

        const results = await saveWidgetPicks<keyof typeof REFUSED>(league, player, async () => {
            if (!keyHash || !entered) return "invalid";
            if (!consumeRateLimit(`widget.new:${clientIpOf(request)}`, NEW_PLAYERS_PER_HOUR, HOUR_MS).allowed) return "tooMany";
            return userRepository.createWidgetPlayer({ leagueId: league.id, keyHash, username: entered.tag, name: entered.name, email: entered.email ?? null });
        }, picks);
        return typeof results === "string" ? json({ error: results }, REFUSED[results]) : json({ results });
    });
}
