import type { ChannelLeague, User } from "@prisma/client";
import type { Locale } from "@/i18n/request";
import { logError } from "@/app/lib/errors";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { fromWire, MATCHES, matchesOf, type PickResult, wireId } from "@/app/server/modules/matches";
import { channelLeagueRepository } from "../db/repositories/channelLeagueRepository";
import { prizeRepository } from "../db/repositories/prizeRepository";
import { privateLeagueRepository } from "../db/repositories/privateLeagueRepository";
import { type LeagueGame, overLast, PAST_MS, type PickInput, postedGames, toLeagueGame } from "./channelPlay";
import { hockeyMatch } from "./matchView";
import { nhlToday } from "./nhlWeek";

// What the widget on somebody's website does. `player` is null before the first save.

export interface WidgetLeague { id: string; name: string; tournaments: TournamentCode[]; channel: ChannelLeague | null }

const SOON_MS = 7 * 24 * 3_600_000;
/** Of each tournament: the last week of the NHL and the next one, with room. */
const GAMES_READ = 130;

/** `games` in order of start. Those of the next 7 days, or in a longer break those of the first day with games. */
export function soonOnly<T extends { startsAt: string }>(games: T[], now: Date): T[] {
    const before = (end: number) => games.filter((g) => Date.parse(g.startsAt) < end);
    const soon = before(now.getTime() + SOON_MS);
    return soon.length || !games.length ? soon : before(Date.parse(games[0].startsAt) + 24 * 3_600_000);
}

/** `tournament`: only when the league has several. */
type WidgetGame = LeagueGame & { tournament?: string };

async function games({ id, tournaments, channel }: WidgetLeague, userId: string | null, now: Date, lang: Locale): Promise<WidgetGame[]> {
    if (channel) return postedGames(id, userId, now, lang);
    const since = new Date(now.getTime() - PAST_MS);
    const lists = await Promise.all(tournaments.map(async (code) => {
        const { name } = TOURNAMENTS[code];
        const found = (await matchesOf(code).find(code, { since }, userId, now, GAMES_READ)).map((m) => toLeagueGame(m, lang));
        return tournaments.length > 1 ? found.map((game) => ({ ...game, tournament: name })) : found;
    }));
    const all: WidgetGame[] = lists.flat().sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const soon = new Set(soonOnly(all.filter((g) => g.open), now));
    return overLast(all.filter((g) => soon.has(g) || Date.parse(g.startsAt) <= now.getTime()));
}

export async function openWidget(league: WidgetLeague, player: User | null, lang: Locale, now: Date = new Date()) {
    const [list, periods, awards, face] = await Promise.all([
        games(league, player?.id ?? null, now, lang),
        prizeRepository.hasPeriods(league.id, nhlToday(now)),
        prizeRepository.hasAwards(league.id),
        // A look never stops a prediction: without it the widget shows the usual one.
        privateLeagueRepository.face(league.id).catch((err) => {
            logError("widget.face", err, { leagueId: league.id });
            return null;
        }),
    ]);
    return {
        channel: { title: league.name, username: null },
        joined: player !== null,
        /** Whether there is one: the address itself never leaves the server. */
        email: !!player?.widgetEmail,
        prizes: periods || awards,
        games: list,
        face,
    };
}

/** `create` makes the player of a first save. It is called only when a pick can be saved; a text is the reason why there is no player. */
export async function saveWidgetPicks<R extends string>(
    league: WidgetLeague, player: User | null, create: () => Promise<User | R>, picks: PickInput[], now: Date = new Date(),
): Promise<{ gameId: number; result: PickResult }[] | R> {
    const asked = picks.map((p) => fromWire(p.gameId));
    const idsOf = (code: TournamentCode) => asked.filter((m) => m.sport === TOURNAMENTS[code].sport).map((m) => m.id);
    const matches = league.channel
        ? (await channelLeagueRepository.postedGames(league.id, null, { id: { in: idsOf("NHL") } })).map((g) => hockeyMatch(g, now))
        : (await Promise.all(league.tournaments.map((code) => matchesOf(code).find(code, { ids: idsOf(code) }, null, now)))).flat();
    const open = new Map(matches.map((m) => [wireId(m), m.open]));
    const refused = (gameId: number): PickResult => (open.has(gameId) ? "closed" : "unknown");
    // Nothing to save: a request like that must not make a player.
    if (!picks.some((p) => open.get(p.gameId))) return picks.map(({ gameId }) => ({ gameId, result: refused(gameId) }));

    const who = player ?? await create();
    if (typeof who === "string") return who;
    const results: { gameId: number; result: PickResult }[] = [];
    for (const { gameId, home, away } of picks) {
        const { sport, id } = fromWire(gameId);
        results.push({ gameId, result: open.get(gameId) ? await MATCHES[sport].save(who.id, id, { home, away }, now) : refused(gameId) });
    }
    return results;
}
