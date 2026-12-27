import type { ChannelLeague, MatchStatus, User } from "@prisma/client";
import type { Locale } from "@/i18n/request";
import { logError } from "@/app/lib/errors";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { channelLeagueRepository } from "../db/repositories/channelLeagueRepository";
import { matchRepository, type MatchWithPick } from "../db/repositories/matchRepository";
import { isNhlGameOpen, nhlRepository } from "../db/repositories/nhlRepository";
import { predictionRepository } from "../db/repositories/predictionRepository";
import { prizeRepository } from "../db/repositories/prizeRepository";
import { privateLeagueRepository } from "../db/repositories/privateLeagueRepository";
import { type LeagueGame, overLast, PAST_MS, type PickInput, type PickResult, postedGames, toLeagueGame } from "./channelPlay";
import { calculatePoints } from "./ScoringService";
import { nhlToday } from "./nhlWeek";

// What the widget on somebody's website does. `player` is null before the first save.

export interface WidgetLeague { id: string; name: string; tournaments: TournamentCode[]; channel: ChannelLeague | null }

const SOON_MS = 7 * 24 * 3_600_000;
/** Of each tournament: the last week of the NHL and the next one, with room. */
const GAMES_READ = 130;
const OPEN: MatchStatus[] = ["SCHEDULED", "TIMED"];

const isMatchOpen = (match: { status: MatchStatus; utcDate: Date }, now: Date) => OPEN.includes(match.status) && match.utcDate > now;

/** A football match in the form of an NHL game. Its id is negative, so that one list and one kind of pick hold both sports. */
export function toFootballGame(match: MatchWithPick, now: Date): LeagueGame {
    const home = match.homeScoreReg ?? match.homeScoreFt;
    const away = match.awayScoreReg ?? match.awayScoreFt;
    const regulation = match.status === "FINISHED" && home !== null && away !== null ? { home, away } : null;
    const [saved] = match.predictions;
    const pick = saved ? { home: saved.homeScore, away: saved.awayScore } : null;
    const named = (team: MatchWithPick["homeTeam"]) => ({ name: team.shortName || team.name, logo: team.crestUrl ?? "" });
    return {
        id: -match.id,
        startsAt: match.utcDate.toISOString(),
        status: match.status,
        open: isMatchOpen(match, now),
        home: named(match.homeTeam),
        away: named(match.awayTeam),
        regulation,
        final: null,
        pick,
        points: pick && regulation ? calculatePoints(pick, regulation) : null,
    };
}

/** `games` in order of start. Those of the next 7 days, or in a longer break those of the first day with games. */
export function soonOnly<T extends { startsAt: string }>(games: T[], now: Date): T[] {
    const before = (end: number) => games.filter((g) => Date.parse(g.startsAt) < end);
    const soon = before(now.getTime() + SOON_MS);
    return soon.length || !games.length ? soon : before(Date.parse(games[0].startsAt) + 24 * 3_600_000);
}

const footballIds = (tournaments: TournamentCode[]) => tournaments.flatMap((code) => TOURNAMENTS[code].competitionId ?? []);

/** `tournament`: only when the league has several. */
type WidgetGame = LeagueGame & { tournament?: string };

async function games({ id, tournaments, channel }: WidgetLeague, userId: string | null, now: Date, lang: Locale): Promise<WidgetGame[]> {
    if (channel) return postedGames(id, userId, now, lang);
    const since = { gte: new Date(now.getTime() - PAST_MS) };
    const lists = await Promise.all(tournaments.map(async (code) => {
        const { competitionId, name } = TOURNAMENTS[code];
        const found = competitionId === null
            ? (await nhlRepository.findWithPick({ startsAt: since }, userId, GAMES_READ)).map((g) => toLeagueGame(g, now, lang))
            : (await matchRepository.findWithPick({ competitionId, utcDate: since }, userId, GAMES_READ)).map((m) => toFootballGame(m, now));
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
    const nhl = picks.map((p) => p.gameId).filter((id) => id > 0);
    const football = picks.map((p) => -p.gameId).filter((id) => id > 0);
    const competitions = league.channel ? [] : footballIds(league.tournaments);
    const [hockeyGames, matches] = await Promise.all([
        !nhl.length ? []
            : league.channel ? channelLeagueRepository.postedGames(league.id, null, { id: { in: nhl } })
            : league.tournaments.includes("NHL") ? nhlRepository.findWithPick({ id: { in: nhl } }, null) : [],
        football.length && competitions.length ? matchRepository.findWithPick({ id: { in: football }, competitionId: { in: competitions } }, null) : [],
    ]);
    const open = new Map([
        ...hockeyGames.map((g) => [g.id, isNhlGameOpen(g, now)] as const),
        ...matches.map((m) => [-m.id, isMatchOpen(m, now)] as const),
    ]);
    const refused = (gameId: number): PickResult => (open.has(gameId) ? "closed" : "unknown");
    // Nothing to save: a request like that must not make a player.
    if (!picks.some((p) => open.get(p.gameId))) return picks.map(({ gameId }) => ({ gameId, result: refused(gameId) }));

    const who = player ?? await create();
    if (typeof who === "string") return who;
    const results: { gameId: number; result: PickResult }[] = [];
    for (const { gameId, home, away } of picks) {
        if (!open.get(gameId)) results.push({ gameId, result: refused(gameId) });
        else if (gameId > 0) results.push({ gameId, result: await nhlRepository.savePrediction(who.id, gameId, home, away, now) });
        else {
            await predictionRepository.upsert(who.id, -gameId, home, away);
            results.push({ gameId, result: "saved" });
        }
    }
    return results;
}
