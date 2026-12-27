import { leagueTable } from "@/app/server/services/channelPlay";
import { asVisitor, forAll, json, type Params } from "../guard";

export async function GET(request: Request, params: Params) {
    return asVisitor(request, params, async (visitor) => {
        const period = new URL(request.url).searchParams.get("period") === "week" ? "week" : "season";
        return json(await forAll(visitor, `table ${period}`, () => leagueTable(visitor.league.id, visitor.player, period)));
    });
}
