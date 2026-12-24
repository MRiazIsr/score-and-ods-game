import { openWidget } from "@/app/server/services/widgetPlay";
import { asVisitor, forAll, json, type Params } from "./guard";

export async function GET(request: Request, params: Params) {
    return asVisitor(request, params, async (visitor) =>
        json(await forAll(visitor, "league", () => openWidget(visitor.league, visitor.player, visitor.lang))));
}
