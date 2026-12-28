import { logError } from "@/app/lib/errors";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { openLeague } from "@/app/server/modules/telegram/play";
import { asPlayer, json } from "./guard";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
    return asPlayer(request, params, async ({ league, user, account }) => {
        const [opened, face] = await Promise.all([
            openLeague(league, user, account),
            // A look never stops a prediction: without it the app shows the usual one.
            privateLeagueRepository.face(league.id).catch((err) => {
                logError("miniApp.face", err, { leagueId: league.id });
                return null;
            }),
        ]);
        return json({ ...opened, face });
    });
}
