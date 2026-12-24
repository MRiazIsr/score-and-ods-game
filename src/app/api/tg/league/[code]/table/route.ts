import { leagueTable } from "@/app/server/services/channelPlay";
import { asPlayer, json } from "../guard";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
    return asPlayer(request, params, async ({ league, account }) => {
        const period = new URL(request.url).searchParams.get("period") === "week" ? "week" : "season";
        return json(await leagueTable(league.id, account, period));
    });
}
