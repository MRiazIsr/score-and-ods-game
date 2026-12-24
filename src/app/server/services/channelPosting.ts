import type { ChannelLeague, ChannelPostKind } from "@prisma/client";
import { logError } from "@/app/lib/errors";
import { channelLeagueRepository as leagues } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelPostRepository as posts, type GameWithTeams } from "@/app/server/db/repositories/channelPostRepository";
import { channelTableRepository as tables } from "@/app/server/db/repositories/channelTableRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import type { BotApi } from "@/app/server/telegram/botApi";
import { leagueLink, telegramConfig } from "@/app/server/telegram/config";
import { currentSlot, type GamesSlot, localDay, nextDay, RESULTS_WAIT_MS, resultsDueAt, slotOf } from "./channelSchedule";
import { gamesPost, POST_BUTTON, type PostGame, type ResultGame, resultsPost } from "./channelTexts";
import { toNhlGameView } from "./nhlGames";

export type PostOutcome = "sent" | "nothing" | "already" | "refused" | "unknown";

type SlotWithGames = GamesSlot & { games: GameWithTeams[] };

const HOUR_MS = 3_600_000;
/** A post also has the games that start this soon after the next one: everybody gets at least an hour to predict. */
const TIME_TO_PREDICT_MS = HOUR_MS;
const MOVED_MS = 12 * HOUR_MS;
const RESULTS_GIVE_UP_MS = 48 * HOUR_MS;
const DAYS_AHEAD = 7;

const toPostGame = (g: GameWithTeams): PostGame => ({ id: g.id, startsAt: g.startsAt, home: g.homeTeam, away: g.awayTeam });

/** From the current slot to 7 days ahead: those without a games post, with the games each would send. Slots without games are left out. */
async function openSlots(league: ChannelLeague, now: Date): Promise<SlotWithGames[]> {
    const today = currentSlot(now, league).day;
    const slots = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => slotOf(nextDay(today, i), league));
    const until = (s: GamesSlot) => new Date(s.to.getTime() + TIME_TO_PREDICT_MS);
    const [games, posted] = await Promise.all([
        posts.openGames(league, now, until(slots[DAYS_AHEAD])),
        posts.days(league.id, "GAMES", today),
    ]);
    return slots
        .filter((s) => s.from < s.to && !posted.includes(s.day))
        .map((s) => ({ ...s, games: games.filter((g) => g.startsAt > s.from && g.startsAt <= until(s)) }))
        .filter((s) => s.games.length > 0);
}

/** Call it before a claim: it throws when the feature is off. */
function postButton(league: ChannelLeague, text: string): { text: string; url: string } {
    const config = telegramConfig();
    if (!config) throw new Error("Telegram is not configured");
    return { text, url: leagueLink(config, league.code) };
}

/** Sends a claimed post. Only a clear refusal gives the claim back: a missed post is better than a duplicate. */
async function send(
    league: ChannelLeague, bot: BotApi, kind: ChannelPostKind, day: string, html: string, button: { text: string; url: string }, now: Date,
): Promise<PostOutcome> {
    const chatId = Number(league.chatId);
    const result = await bot.sendPost(chatId, html, button);
    if (result.kind === "sent") {
        await posts.markSent(league.id, kind, day, result.messageId, now);
        return "sent";
    }
    logError("channels.send", result.kind === "refused" ? result.description : "no clear answer", { leagueId: league.id, kind, day });
    if (result.kind === "refused") {
        await posts.release(league.id, kind, day);
        if (result.gone) await leagues.disconnect(chatId);
    }
    return result.kind;
}

async function postGames(league: ChannelLeague, bot: BotApi, { day, games }: SlotWithGames, now: Date): Promise<PostOutcome> {
    const button = postButton(league, POST_BUTTON.games);
    const claimed = await posts.claimGames(league, day, games);
    if (!claimed) return "already";
    if (!claimed.length) return "nothing";
    return send(league, bot, "GAMES", day, gamesPost(claimed.map(toPostGame), league.timeZone), button, now);
}

function toResultGame(game: GameWithTeams, postedStart: Date): ResultGame {
    const { regulation, final } = toNhlGameView({ ...game, predictions: [] });
    let outcome: ResultGame["outcome"] = "running";
    if (regulation) outcome = "finished";
    else if (game.status === "CANCELED") outcome = "cancelled";
    else if (game.status === "POSTPONED" || game.status === "SUSPENDED" || game.startsAt.getTime() > postedStart.getTime() + MOVED_MS) outcome = "moved";
    // The start as it was in the post: a moved game must not stretch the dates of the title.
    return { ...toPostGame(game), startsAt: postedStart, outcome, regulation, final };
}

/** Null: not due. */
async function postResults(league: ChannelLeague, bot: BotApi, day: string, now: Date): Promise<PostOutcome | null> {
    const games = (await posts.postedGames(league.id, day)).map((g) => toResultGame(g.game, g.postedStart!));
    if (!games.length) return null;
    const lastStart = new Date(Math.max(...games.map((g) => g.startsAt.getTime())));
    if (now.getTime() > resultsDueAt(lastStart, league).getTime() + RESULTS_GIVE_UP_MS) return null;
    // Not before the first results time after connecting or changing the times, so that neither sends a post at once.
    const active = (league.activeFrom?.getTime() ?? 0) - 2 * HOUR_MS;
    const due = resultsDueAt(new Date(Math.max(lastStart.getTime(), active)), league).getTime();
    const settled = games.filter((g) => g.outcome !== "running").length;
    if (!settled || now.getTime() < due + (settled === games.length ? 0 : RESULTS_WAIT_MS)) return null;

    const [best, table, players] = await Promise.all([
        tables.table(league.id, { day }, 3),
        nhlRepository.currentSeason().then((season) => tables.table(league.id, { season: season! }, 10)),
        tables.playerCount(league.id),
    ]);
    const html = resultsPost({ games, timeZone: league.timeZone, best: best.rows.filter((r) => r.points > 0), table: table.rows, players });
    const button = postButton(league, POST_BUTTON.results);
    if (!(await posts.claimResults(league.id, day))) return "already";
    return send(league, bot, "RESULTS", day, html, button, now);
}

async function runLeague(league: ChannelLeague, bot: BotApi, now: Date): Promise<PostOutcome[]> {
    const outcomes: PostOutcome[] = [];
    // Older posts are given up long before.
    const since = nextDay(localDay(now, league.timeZone), -7);
    const [posted, done] = await Promise.all([posts.days(league.id, "GAMES", since), posts.days(league.id, "RESULTS", since)]);
    for (const day of posted.filter((d) => !done.includes(d))) {
        const outcome = await postResults(league, bot, day, now);
        if (outcome) outcomes.push(outcome);
    }
    const slot = (await openSlots(league, now)).find((s) => s.from <= now);
    if (slot && league.activeFrom && slot.from >= league.activeFrom) outcomes.push(await postGames(league, bot, slot, now));
    return outcomes;
}

/** One run of the timer: everything that is due, one league after another. Counts one outcome per post, or "nothing" per league. */
export async function runDuePosts(bot: BotApi, now?: Date): Promise<Record<PostOutcome, number>> {
    const counts = { sent: 0, nothing: 0, already: 0, refused: 0, unknown: 0 };
    for (const league of await leagues.connected()) {
        try {
            // The clock is read again for each league: a long run must not post a game that has started.
            const outcomes = await runLeague(league, bot, now ?? new Date());
            for (const outcome of outcomes.length ? outcomes : ["nothing" as const]) counts[outcome]++;
        } catch (e) {
            logError("channels.runDuePosts", e, { leagueId: league.id });
        }
    }
    return counts;
}

/** `day` is the one the page showed, from plannedPosts: a second click must not send the next day. */
export async function postNow(league: ChannelLeague, day: string, bot: BotApi, now: Date = new Date()): Promise<PostOutcome> {
    if (league.chatId === null) return "refused";
    const [slot] = await openSlots(league, now);
    if (slot?.day === day) return postGames(league, bot, slot, now);
    if (slot) return "already";
    // Nothing is left to send: because that day has its post, or because there are no games.
    return (await posts.days(league.id, "GAMES", currentSlot(now, league).day)).includes(day) ? "already" : "nothing";
}

/** For the admin page: the next scheduled post, and what "Post now" would send. Null: no games within 7 days. */
export async function plannedPosts(league: ChannelLeague, now: Date = new Date()): Promise<{
    scheduled: { at: Date; games: PostGame[] } | null;
    now: { day: string; games: PostGame[] } | null;
}> {
    if (league.chatId === null) return { scheduled: null, now: null };
    const slots = await openSlots(league, now);
    const scheduled = slots.find((s) => league.activeFrom && s.from >= league.activeFrom);
    return {
        scheduled: scheduled ? { at: scheduled.from, games: scheduled.games.map(toPostGame) } : null,
        now: slots[0] ? { day: slots[0].day, games: slots[0].games.map(toPostGame) } : null,
    };
}
