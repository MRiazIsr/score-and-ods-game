import { z } from "zod";
import { readJson } from "@/app/api/readJson";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { forgetTables } from "@/app/server/services/tableCache";
import { asVisitor, json, type Params } from "../guard";
import { Email } from "../player";

const Body = z.object({ email: Email });

/** The email for prizes, first or changed. */
export async function PUT(request: Request, params: Params) {
    return asVisitor(request, params, async ({ league, player }) => {
        const body = Body.safeParse(await readJson(request));
        if (!body.success || !player) return json({ error: "invalid" }, 400);
        await userRepository.setWidgetEmail(player.id, body.data.email);
        // Now the player can stand on a prize place. Not on every change: it makes the server count everything again.
        if (!player.widgetEmail) forgetTables(league.id);
        return json({});
    });
}
