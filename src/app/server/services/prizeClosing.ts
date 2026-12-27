import { logError } from "@/app/lib/errors";
import { prizeRepository, type AwardData, type Period, type PeriodChange, type PrizeLeague, type PrizePart } from "../db/repositories/prizeRepository";
import { removePicture } from "./pictureStorage";
import { addDays, leagueDay, periodCanClose, seasonIsOver, winners } from "./leaguePrizes";

// Fixing the winners of the periods that are over. The hourly fetcher runs it, after the points are awarded.

/** What to count and what becomes of the row, when this period can be closed now. */
interface Due { from: string; to: string; part: PrizePart; change: PeriodChange }

async function due(leagueId: string, league: PrizeLeague, period: Period, now: Date): Promise<Due | null> {
    const { id, kind, from, tournament, season } = period;
    if (kind === "SEASON") {
        const games = await prizeRepository.seasonGames(tournament!, season!);
        const today = leagueDay(now, tournament === "NHL");
        if (!seasonIsOver(games, today, await prizeRepository.seasonEnd(tournament!, season!))) return null;
        const to = games.filter((g) => g.status === "FINISHED").map((g) => g.day).sort().at(-1)!;
        return { from, to, part: { tournament: tournament!, season: season! }, change: { remove: [id] } };
    }
    const nhl = league.tournaments.includes("NHL");
    // A week's row is closed one week at a time.
    const to = kind === "WEEK" ? addDays(from, 6) : period.to!;
    const days = { from, to };
    if (!periodCanClose(to, await prizeRepository.periodGames(leagueId, league, days), now, nhl)) return null;
    const next = addDays(from, 7);
    const goesOn = kind === "WEEK" && (period.to === null || next <= period.to);
    return { ...days, part: days, change: goesOn ? { update: [{ id, data: { from: next } }] } : { remove: [id] } };
}

/** Closes the first period of the league that can be closed. False when there is none. */
async function closeNext(leagueId: string, league: PrizeLeague, now: Date): Promise<boolean> {
    const pictures = await prizeRepository.closeStep(leagueId, async (periods) => {
        for (const period of periods) {
            const found = await due(leagueId, league, period, now);
            if (!found) continue;
            const { from, to, part, change } = found;
            const won = winners(await prizeRepository.ranking(leagueId, league, part), period.prizes);
            const awards = won.map((w): AwardData => ({
                kind: period.kind, from, to, tournament: period.tournament,
                userId: w.player.userId, name: w.player.name, place: w.place, fromBottom: w.fromBottom, prize: w.text, email: w.player.email,
            }));
            return { awards, change };
        }
        return null;
    });
    await Promise.all((pictures ?? []).map(removePicture));
    return pictures !== null;
}

/** Every period of every league that is over. A league that fails does not hold back the others. */
export async function closePrizePeriods(now: Date = new Date()): Promise<{ closed: number; failed: number }> {
    let closed = 0;
    let failed = 0;
    for (const leagueId of await prizeRepository.leaguesWithPeriods()) {
        try {
            const league = await prizeRepository.league(leagueId);
            while (league && (await closeNext(leagueId, league, now))) closed++;
        } catch (err) {
            failed++;
            logError("prizes.close", err, { leagueId });
        }
    }
    return { closed, failed };
}
