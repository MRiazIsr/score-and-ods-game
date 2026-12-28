import { channelPostRepository } from "@/app/server/db/repositories/channelPostRepository";
import type { Channel } from "@/app/server/db/repositories/channelLeagueRepository";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { byStart, matchesOf } from "@/app/server/modules/matches";
import { leagueDay, weekOf } from "@/app/server/services/leaguePrizes";
import type { MatchView } from "@/app/server/services/matchView";
import { dayIn, mondayOf } from "@/app/server/services/nhlWeek";

const WEEKS = 2;
/** Of each tournament: two full weeks of the NHL, with room. */
const MATCHES_READ = 150;

/**
 * For the ticks, in order of start: of each tournament the first two weeks with matches, from this week on, so also after a break.
 * Without the matches that can no longer be posted.
 */
export async function matchesToTick({ id, tournaments }: Pick<Channel, "id" | "tournaments">, now: Date) {
    const lists = await Promise.all(tournaments.map(async (code) => {
        const week = (m: MatchView) => mondayOf(dayIn(TOURNAMENTS[code].timeZone, new Date(m.startsAt)));
        const monday = weekOf(leagueDay(now, [code])).from;
        // Midnight in UTC comes before the tournament's own one, so the last matches of the week before can be among them.
        const found = (await matchesOf(code).find(code, { since: new Date(monday) }, null, now, MATCHES_READ)).filter((m) => week(m) >= monday);
        const weeks = [...new Set(found.map(week))].slice(0, WEEKS);
        return found.filter((m) => weeks.includes(week(m)));
    }));
    return channelPostRepository.withTicks(id, lists.flat().sort(byStart));
}
