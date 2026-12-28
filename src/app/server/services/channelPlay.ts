import type { ChannelLeague, MatchStatus, User } from "@prisma/client";
import type { Locale } from "@/i18n/request";
import type { ScoreBoardEntry } from "@/app/server/modules/competitions/types";
import { leagueTables, type TableRow } from "@/app/server/modules/leagues/table";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { type PickResult, wireId } from "@/app/server/modules/matches";
import type { TelegramUser } from "@/app/server/telegram/initData";
import { channelLeagueRepository } from "../db/repositories/channelLeagueRepository";
import { channelTableRepository } from "../db/repositories/channelTableRepository";
import { isNhlGameOpen, nhlRepository } from "../db/repositories/nhlRepository";
import { prizeRepository } from "../db/repositories/prizeRepository";
import { userRepository } from "../db/repositories/userRepository";
import { playerName, teamName } from "./channelTexts";
import { placeRange } from "./leaguePrizes";
import { hockeyMatch, type MatchView, type TeamView } from "./matchView";
import { nhlToday } from "./nhlWeek";
import { leagueMarks, runningPrizes, type Marks } from "./prizes";
import { keptTable, type TablePeriod } from "./tableCache";

// What the mini app does, and the tables of every league with players from Telegram or a widget. `account` is that of the Telegram player, null before the first save.

type League = Pick<ChannelLeague, "id" | "name" | "chatTitle" | "chatUsername">;
export interface PickInput { gameId: number; home: number; away: number }

export const PAST_MS = 7 * 24 * 3_600_000;
const OVER: MatchStatus[] = ["FINISHED", "CANCELED", "POSTPONED"];
const TABLE_LIMIT = 100;
/** The mini app shows fewer: the first places, the one that gets the prize from the bottom, and the player's own. */
const SHORT_TABLE = 20;

/** A match as the mini app and the widget get it. */
export function toLeagueGame(match: MatchView, lang: Locale = "ru") {
    const { startsAt, status, open, home, away, score, after, pick, points, sport } = match;
    const named = ({ name, tla, crest }: TeamView) => ({ name: lang === "ru" && sport === "hockey" ? teamName({ abbrev: tla, shortName: name }) : name, logo: crest });
    return {
        id: wireId(match), startsAt, status, open, home: named(home), away: named(away),
        regulation: status === "FINISHED" ? score : null,
        /** Of hockey only: the texts know overtime and the shootout. */
        final: after.find((a): a is typeof a & { by: "OT" | "SO" } => a.by === "OT" || a.by === "SO") ?? null,
        pick, points,
    };
}
export type LeagueGame = ReturnType<typeof toLeagueGame>;

/** `games` in order of start: the open ones and those in play first, then the finished ones, newest first. */
export const overLast = <T extends { status: MatchStatus }>(games: T[]): T[] =>
    [...games.filter((g) => !OVER.includes(g.status)), ...games.filter((g) => OVER.includes(g.status)).reverse()];

/** All games that are not over, and those of the last week. */
export async function postedGames(leagueId: string, userId: string | null, now: Date, lang?: Locale): Promise<LeagueGame[]> {
    const found = await channelLeagueRepository.postedGames(leagueId, userId, {
        OR: [{ status: { notIn: OVER } }, { startsAt: { gte: new Date(now.getTime() - PAST_MS) } }],
    });
    return overLast(found.map((game) => toLeagueGame(hockeyMatch(game, now), lang)));
}

export async function openLeague(league: League, user: TelegramUser, account: User | null, now: Date = new Date()) {
    const joined = !!account && await channelTableRepository.isPlayer(league.id, account.id);
    if (joined) await channelTableRepository.rename(league.id, account.id, playerName(user));
    return {
        channel: { title: league.chatTitle ?? league.name, username: league.chatUsername },
        joined,
        prizes: await prizeRepository.hasPeriods(league.id, nhlToday(now)) || await prizeRepository.hasAwards(league.id),
        games: await postedGames(league.id, account?.id ?? null, now),
    };
}

export async function savePicks(league: League, user: TelegramUser, account: User | null, picks: PickInput[], now?: Date):
    Promise<{ gameId: number; result: PickResult }[]> {
    const posted = await channelLeagueRepository.postedGames(league.id, null, { id: { in: picks.map((p) => p.gameId) } });
    const known = new Map(posted.map((g) => [g.id, g]));
    const checked = picks.map((pick) => {
        const game = known.get(pick.gameId);
        const result: PickResult | null = !game ? "unknown" : isNhlGameOpen(game, now) ? null : "closed";
        return { ...pick, result };
    });
    // Nothing to save: a request like that must not make an account or a player.
    if (checked.every((p) => p.result)) return checked.map((p) => ({ gameId: p.gameId, result: p.result! }));

    // A neutral seed: no Telegram name may appear on the site.
    const { id } = account ?? await userRepository.createWithTelegram(String(user.id), "tg");
    const results: { gameId: number; result: PickResult }[] = [];
    try {
        for (const { gameId, home, away, result } of checked) {
            results.push({ gameId, result: result ?? await nhlRepository.savePrediction(id, gameId, home, away, now) });
        }
    } finally {
        // Also after a failure: a saved pick must count in the table.
        if (results.some((r) => r.result === "saved")) await channelTableRepository.join(league.id, id, playerName(user));
    }
    return results;
}

/** One table for the mini app, the widget and the site, up to 30 seconds old. `only`: one tournament instead of the sum. */
const fullTable = (leagueId: string, period: TablePeriod, now: Date, only?: TournamentCode) =>
    keptTable(leagueId, `${period} ${only ?? ""}`, now, async () => {
        const league = await prizeRepository.league(leagueId);
        if (!league) return { rows: [], players: 0 };
        const parts = await leagueTables.parts(league, period, now, only);
        // In a channel a week without matches has no table.
        const rows = league.channel && !parts.length ? [] : await leagueTables.table(leagueId, league, parts);
        return { rows, players: league.channel ? await channelTableRepository.playerCount(leagueId) : rows.length };
    });

/** For the page of a league on the site: the top 100, and the player's own place when it is below them. */
export async function tableOnSite(leagueId: string, userId: string, period: TablePeriod, now: Date = new Date(), only?: TournamentCode) {
    const { rows, players } = await fullTable(leagueId, period, now, only);
    const me = rows.find((r) => r.userId === userId);
    const entries = rows.slice(0, TABLE_LIMIT).map((r): ScoreBoardEntry => ({
        userId: r.userId, userName: "", tag: r.name, points: r.points,
        predictedCount: r.exact, predictedDifference: r.difference, predictedOutcome: r.outcome,
    }));
    return { entries, below: me && me.place > TABLE_LIMIT ? { place: me.place, points: me.points } : null, players };
}

/** For the owner: the best of the season among those who came through the widget, the newest of the others, and how many there are. Not for a channel league. */
export async function widgetPlayersForOwner(leagueId: string, limit: number, now: Date = new Date()) {
    const [{ rows }, newest] = await Promise.all([fullTable(leagueId, "season", now), userRepository.widgetPlayers(leagueId, limit)]);
    const all = rows.filter((r) => r.widget);
    const first = all.slice(0, limit).map(({ userId, name, place, points }) => ({ userId, name, place, points, hidden: false, site: true }));
    const shown = new Set(first.map((p) => p.userId));
    return { first, newest: newest.filter((p) => !shown.has(p.userId)).map((p) => ({ ...p, hidden: false, site: true })), count: all.length };
}

/** For the mini app. `below`: the rows under the first ones, in the order of their places. */
export async function leagueTable(leagueId: string, account: User | null, period: TablePeriod, now: Date = new Date()) {
    const [{ rows, players }, prizes, marks] = await Promise.all([fullTable(leagueId, period, now), runningPrizes(leagueId, now), leagueMarks(leagueId, now)]);
    // Prizes of own dates have no table of their own here.
    const bottomId = prizes.find((p) => p.kind === period.toUpperCase())?.bottomUserId;
    const mine = rows.findIndex((r) => r.userId === account?.id);
    const bottom = rows.findIndex((r) => r.userId === bottomId);
    // The id stays here; `mine` is what the client gets instead.
    const publicRow = ({ userId, place, name, points, exact }: TableRow): { place: string; name: string; points: number; exact: number; mine: boolean; marks?: Marks } =>
        ({ place: String(place), name, points, exact, mine: userId === account?.id, ...(marks[userId] && { marks: marks[userId] }) });
    const below = [...new Set([mine, bottom])].filter((i) => i >= SHORT_TABLE).sort((a, b) => a - b)
        // A shared place is a range for the player only: the other rows keep the one number, prizes go by it.
        .map((i) => i === mine && i !== bottom ? { ...publicRow(rows[i]), place: placeRange(rows, i) } : publicRow(rows[i]));
    return { rows: rows.slice(0, SHORT_TABLE).map(publicRow), below, players };
}

/** For the page of the league on the site: the same table, and the posted games a member can still predict. */
export async function channelLeagueOnSite(leagueId: string, userId: string, period: TablePeriod, now: Date = new Date()) {
    const [table, posted] = await Promise.all([
        tableOnSite(leagueId, userId, period, now),
        channelLeagueRepository.postedGames(leagueId, userId, { startsAt: { gt: now } }),
    ]);
    return { ...table, games: posted.map((g) => hockeyMatch(g, now)).filter((g) => g.open) };
}
