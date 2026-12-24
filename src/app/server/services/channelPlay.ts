import type { ChannelLeague, MatchStatus, User } from "@prisma/client";
import type { TelegramUser } from "@/app/server/telegram/initData";
import { channelLeagueRepository } from "../db/repositories/channelLeagueRepository";
import { channelTableRepository, type TablePart, type TableRow } from "../db/repositories/channelTableRepository";
import { isNhlGameOpen, nhlRepository } from "../db/repositories/nhlRepository";
import { userRepository } from "../db/repositories/userRepository";
import { playerName, teamName } from "./channelTexts";
import { type NhlGameView, toNhlGameView } from "./nhlGames";
import { mondayOf, nhlToday } from "./nhlWeek";
import { keptTable } from "./tableCache";

// What the mini app does. `account` is that of the Telegram player, null before the first save.

type League = Pick<ChannelLeague, "id" | "name" | "chatTitle" | "chatUsername">;
export interface PickInput { gameId: number; home: number; away: number }
export type PickResult = "saved" | "closed" | "unknown";

const PAST_MS = 7 * 24 * 3_600_000;
const OVER: MatchStatus[] = ["FINISHED", "CANCELED", "POSTPONED"];
const TABLE_LIMIT = 100;

/** Open games and those in play, then the last week's finished ones, newest first. */
async function games(leagueId: string, userId: string | null, now: Date): Promise<NhlGameView[]> {
    const found = await channelLeagueRepository.postedGames(leagueId, userId, {
        OR: [{ status: { notIn: OVER } }, { startsAt: { gte: new Date(now.getTime() - PAST_MS) } }],
    });
    const over = (g: (typeof found)[number]) => OVER.includes(g.status);
    return [...found.filter((g) => !over(g)), ...found.filter(over).reverse()].map((game) => {
        const view = toNhlGameView(game, now);
        return {
            ...view,
            home: { ...view.home, name: teamName(game.homeTeam) },
            away: { ...view.away, name: teamName(game.awayTeam) },
        };
    });
}

export async function openLeague(league: League, user: TelegramUser, account: User | null, now: Date = new Date()) {
    const joined = !!account && await channelTableRepository.isPlayer(league.id, account.id);
    if (joined) await channelTableRepository.rename(league.id, account.id, playerName(user));
    return {
        channel: { title: league.chatTitle ?? league.name, username: league.chatUsername },
        joined,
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

async function tablePart(period: "week" | "season", now: Date): Promise<TablePart | null> {
    const season = await nhlRepository.currentSeason();
    if (season === null) return null;
    if (period === "season") return { season };
    const monday = mondayOf(nhlToday(now));
    const week = (await nhlRepository.weeks(season)).find((w) => w.start === monday);
    return week ? { season, week: week.week } : null;
}

/** The top 100, and the player's own row when it is below them. Up to 30 seconds old. */
export async function leagueTable(leagueId: string, account: User | null, period: "week" | "season", now: Date = new Date()) {
    const { rows, players } = await keptTable(leagueId, period, now, async () => {
        const part = await tablePart(period, now);
        return {
            rows: part ? await channelTableRepository.table(leagueId, part) : [],
            players: await channelTableRepository.playerCount(leagueId),
        };
    });
    const me = rows.find((r) => r.userId === account?.id);
    // The id stays here; `mine` is what the client gets instead.
    const publicRow = ({ userId, place, name, points, exact }: TableRow) =>
        ({ place, name, points, exact, mine: userId === account?.id });
    return { rows: rows.slice(0, TABLE_LIMIT).map(publicRow), me: me && me.place > TABLE_LIMIT ? publicRow(me) : null, players };
}
