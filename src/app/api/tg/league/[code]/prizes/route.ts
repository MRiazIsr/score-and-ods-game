import { prizeView } from "@/app/server/services/prizes";
import { asPlayer, json } from "../guard";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
    return asPlayer(request, params, async ({ league, account }) => json(await prizeView(league.id, "ru", account?.id ?? null)));
}
