import { prizeView } from "@/app/server/services/prizes";
import { asVisitor, forAll, json, type Params } from "../guard";

export async function GET(request: Request, params: Params) {
    return asVisitor(request, params, async (visitor) =>
        json(await forAll(visitor, "prizes", () => prizeView(visitor.league.id, visitor.lang, visitor.player?.id ?? null))));
}
