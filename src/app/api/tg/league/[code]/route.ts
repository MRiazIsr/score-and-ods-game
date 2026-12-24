import { openLeague } from "@/app/server/services/channelPlay";
import { asPlayer, json } from "./guard";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
    return asPlayer(request, params, async ({ league, user, account }) => json(await openLeague(league, user, account)));
}
