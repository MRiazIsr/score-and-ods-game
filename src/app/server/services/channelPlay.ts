import type { ChannelLeague, MatchStatus, User } from "@prisma/client";
import type { ScoreBoardEntry } from "@/app/server/modules/competitions/types";
import type { TelegramUser } from "@/app/server/telegram/initData";
import { channelLeagueRepository } from "../db/repositories/channelLeagueRepository";
import { channelTableRepository, type TablePart, type TableRow } from "../db/repositories/channelTableRepository";
import { isNhlGameOpen, nhlRepository } from "../db/repositories/nhlRepository";
import { prizeRepository } from "../db/repositories/prizeRepository";
import { userRepository } from "../db/repositories/userRepository";
import { playerName, teamName } from "./channelTexts";
import { placeRange } from "./leaguePrizes";
import { toNhlGameView } from "./nhlGames";
import { mondayOf, nhlToday } from "./nhlWeek";
import { leagueMarks, runningPrizes, type Marks } from "./prizes";
import { keptTable, type TablePeriod } from "./tableCache";

// What the mini app does. `account` is that of the Telegram player, null before the first save.

type League = Pick<ChannelLeague, "id" | "name" | "chatTitle" | "chatUsername">;
export interface PickInput { gameId: number; home: number; away: number }
export type PickResult = "saved" | "closed" | "unknown";

const PAST_MS = 7 * 24 * 3_600_000;
const OVER: MatchStatus[] = ["FINISHED", "CANCELED", "POSTPONED"];
const TABLE_LIMIT = 100;
/** The mini app shows fewer: the first places, the one that gets the prize from the bottom, and the player's own. */
const SHORT_TABLE = 20;

/** Open games and those in play, then the last week's finished ones, newest first. */
async function games(leagueId: string, userId: string | null, now: Date) {
    const found = await channelLeagueRepository.postedGames(leagueId, userId, {
        OR: [{ status: { notIn: OVER } }, { startsAt: { gte: new Date(now.getTime() - PAST_MS) } }],
    });
    const over = (g: (typeof found)[number]) => OVER.includes(g.status);
    return [...found.filter((g) => !over(g)), ...found.filter(over).reverse()].map((game) => {
        const view = toNhlGameView(game, now);
        return {
            ...view,
            home: { name: teamName(game.homeTeam), logo: view.home.logo },
            away: { name: teamName(game.awayTeam), logo: view.away.logo },
        };
    });
}

export async function openLeague(league: League, user: TelegramUser, account: User | null, now: Date = new Date()) {
    const joined = !!account && await channelTableRepository.isPlayer(league.id, account.id);
    if (joined) await channelTableRepository.rename(league.id, account.id, playerName(user));
    return {
        channel: { title: league.chatTitle ?? league.name, username: league.chatUsername },
        joined,
        prizes: await prizeRepository.hasPeriods(league.id, nhlToday(now)) || await prizeRepository.hasAwards(league.id),
        games: await games(league.id, account?.id ?? null, now),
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

async function tablePart(period: TablePeriod, now: Date): Promise<TablePart | null> {
    if (period === "all") return { all: true };
    const season = await nhlRepository.currentSeason();
    if (season === null) return null;
    if (period === "season") return { season };
    const monday = mondayOf(nhlToday(now));
    const week = (await nhlRepository.weeks(season)).find((w) => w.start === monday);
    return week ? { season, week: week.week } : null;
}

/** One table for the mini app and the site, up to 30 seconds old. */
const fullTable = (leagueId: string, period: TablePeriod, now: Date) =>
    keptTable(leagueId, period, now, async () => {
        const part = await tablePart(period, now);
        return {
            rows: part ? await channelTableRepository.table(leagueId, part) : [],
            players: await channelTableRepository.playerCount(leagueId),
        };
    });

/** For the site: the top 100, and the player's own row when it is below them. */
async function topRows(leagueId: string, userId: string | undefined, period: TablePeriod, now: Date) {
    const { rows, players } = await fullTable(leagueId, period, now);
    const me = rows.find((r) => r.userId === userId);
    return { rows: rows.slice(0, TABLE_LIMIT), me: me && me.place > TABLE_LIMIT ? me : null, players };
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
    const [{ rows, me, players }, posted] = await Promise.all([
        topRows(leagueId, userId, period, now),
        channelLeagueRepository.postedGames(leagueId, userId, { startsAt: { gt: now } }),
    ]);
    const entries = rows.map((r): ScoreBoardEntry => ({
        userId: r.userId, userName: "", tag: r.name, points: r.points,
        predictedCount: r.exact, predictedDifference: r.difference, predictedOutcome: r.outcome,
    }));
    return { entries, below: me && { place: me.place, points: me.points }, players, games: posted.map((g) => toNhlGameView(g, now)).filter((g) => g.open) };
}
