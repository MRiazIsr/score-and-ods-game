"use server";

import type { ScoreBoardEntry, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { getSession } from "./auth";
import { tournamentEntries } from "@/app/server/services/leagueBoard";
import { logError } from "@/app/lib/errors";

export async function getScoreBoardEntries(code: TournamentCode, period: ScoreBoardPeriod): Promise<ScoreBoardEntry[]> {
    const session = await getSession();
    if (!session.isLoggedIn) return [];

    try {
        return await tournamentEntries(code, period);
    } catch (err) {
        logError("actions/scoreboard.getScoreBoardEntries", err, { code, period });
        return [];
    }
}
