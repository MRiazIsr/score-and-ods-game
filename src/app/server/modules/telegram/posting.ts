import { logError } from "@/app/lib/errors";
import { type Channel, channelLeagueRepository as leagues } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelPostRepository as posts, type PostKey } from "@/app/server/db/repositories/channelPostRepository";
import { channelTableRepository as tables } from "@/app/server/db/repositories/channelTableRepository";
import { leagueTables } from "@/app/server/modules/leagues/table";
import { wireId } from "@/app/server/modules/matches";
import type { BotApi } from "./botApi";
import { leagueLink, telegramConfig } from "./config";
import { currentSlot, type GamesSlot, localDay, nextDay, RESULTS_WAIT_MS, resultsDueAt, slotOf } from "./schedule";
import { gamesPost, POST_BUTTON, type PostGame, type ResultGame, resultsPost } from "./texts";
import type { MatchView } from "@/app/server/services/matchView";
import type { TablePeriod } from "@/app/server/services/tableCache";

export type PostOutcome = "sent" | "nothing" | "already" | "refused" | "unknown";

type SlotWithMatches = GamesSlot & { matches: MatchView[] };

const HOUR_MS = 3_600_000;
/** A post also has the games that start this soon after the next one: everybody gets at least an hour to predict. */
const TIME_TO_PREDICT_MS = HOUR_MS;
const MOVED_MS = 12 * HOUR_MS;
const RESULTS_GIVE_UP_MS = 48 * HOUR_MS;
const DAYS_AHEAD = 7;

const toPostGame = (m: MatchView): PostGame => ({ id: wireId(m), tournament: m.tournament, startsAt: new Date(m.startsAt), home: m.home, away: m.away });

/**
 * From the current slot to 7 days ahead, with the games each would send. Slots without games are left out.
 * "now": all games that can be posted at this moment. "schedule": what the timer may send at the time of each slot, once a day.
 */
async function openSlots(league: Channel, now: Date, by: "now" | "schedule"): Promise<SlotWithMatches[]> {
    const today = currentSlot(now, league).day;
    const slots = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => slotOf(nextDay(today, i), league));
    const until = (s: GamesSlot) => new Date(s.to.getTime() + TIME_TO_PREDICT_MS);
    const [open, posted] = await Promise.all([
        posts.openMatches(league, now, until(slots[DAYS_AHEAD])),
        posts.days(league.id, "GAMES", today),
    ]);
    // A change or a tick made after the time of a slot must not send its post by surprise.
    const scheduled = (s: GamesSlot) => !posted.includes(s.day) && !!league.activeFrom && s.from >= league.activeFrom;
    const startOf = (m: MatchView) => new Date(m.startsAt);
    const onTime = ({ match, selectedAt }: (typeof open)[number], s: GamesSlot) =>
        startOf(match) > s.from && (league.mode === "ALL" || selectedAt! <= s.from);
    return slots
        .filter((s) => s.from < s.to && (by === "now" || scheduled(s)))
        .map((s) => ({ ...s, matches: open.filter((o) => startOf(o.match) <= until(s) && (by === "now" || onTime(o, s))).map((o) => o.match) }))
        .filter((s) => s.matches.length > 0);
}

/** Call it before a claim: it throws when the feature is off. */
function postButton(league: Channel, text: string, tab?: "table"): { text: string; url: string } {
    const config = telegramConfig();
    if (!config) throw new Error("Telegram is not configured");
    return { text, url: leagueLink(config, league.code, tab) };
}

/** Sends a claimed post. Only a clear refusal gives the claim back, with its games: a missed post is better than a duplicate. */
async function send(
    league: Channel, bot: BotApi, post: PostKey, matches: MatchView[], html: string, button: { text: string; url: string }, now: Date,
): Promise<PostOutcome> {
    const chatId = Number(league.chatId);
    const result = await bot.sendPost(chatId, html, button);
    if (result.kind === "sent") {
        await posts.markSent(league.id, post, result.messageId, now);
        const { chat } = result;
        if (chat && (chat.title !== league.chatTitle || chat.username !== league.chatUsername)) {
            // The post is out, whatever happens to the name.
            await leagues.renameChannel(league.id, chatId, chat).catch((e) => logError("channels.renameChannel", e, { leagueId: league.id }));
        }
        return "sent";
    }
    logError("channels.send", result.kind === "refused" ? result.description : "no clear answer", { leagueId: league.id, ...post });
    if (result.kind === "refused") {
        await posts.release(league.id, post, matches);
        // A bot that lost its right gets the same refusal every time, so the admin has to see it.
        if (result.gone || (await bot.canPost(chatId, bot.botId)) === "no") await leagues.disconnect(chatId);
    }
    return result.kind;
}

/** `more`: also when the day has a games post. */
async function postGames(league: Channel, bot: BotApi, { day, matches }: SlotWithMatches, now: Date, more: boolean): Promise<PostOutcome> {
    const button = postButton(league, POST_BUTTON.games);
    const claim = await posts.claimMatches(league, day, matches, more);
    if (typeof claim === "string") return claim;
    const html = gamesPost(claim.matches.map(toPostGame), league.timeZone);
    return send(league, bot, { kind: "GAMES", day, part: claim.part }, claim.matches, html, button, now);
}

function toResultGame(match: MatchView, postedStart: Date): ResultGame {
    const { status, after } = match;
    const regulation = status === "FINISHED" ? match.score : null;
    let outcome: ResultGame["outcome"] = "running";
    if (regulation) outcome = "finished";
    else if (status === "CANCELED") outcome = "cancelled";
    else if (status === "POSTPONED" || status === "SUSPENDED" || Date.parse(match.startsAt) > postedStart.getTime() + MOVED_MS) outcome = "moved";
    // The start as it was in the post: a moved game must not stretch the dates of the title.
    return { ...toPostGame(match), startsAt: postedStart, outcome, regulation, after };
}

/** Null: not due. */
async function postResults(league: Channel, bot: BotApi, day: string, now: Date): Promise<PostOutcome | null> {
    const games = (await posts.postedOn(league, day, now)).map((p) => toResultGame(p.match, p.postedStart));
    if (!games.length) return null;
    const lastStart = new Date(Math.max(...games.map((g) => g.startsAt.getTime())));
    if (now.getTime() > resultsDueAt(lastStart, league).getTime() + RESULTS_GIVE_UP_MS) return null;
    // Not before the first results time after connecting or changing it, so that neither sends a post at once.
    const active = (league.resultsFrom?.getTime() ?? 0) - 2 * HOUR_MS;
    const due = resultsDueAt(new Date(Math.max(lastStart.getTime(), active)), league).getTime();
    if (now.getTime() < due || games.every((g) => g.outcome === "running")) return null;
    // The sync saves a result first and awards the points a moment later: until then the table would be wrong.
    const settled = games.every((g) => g.outcome !== "running") && !(await posts.hasUnscored(league, day));
    if (!settled && now.getTime() < due + RESULTS_WAIT_MS) return null;

    const scope = { tournaments: league.tournaments, channel: true, chosenFrom: null, rules: league.rules };
    const tableOf = async (period: TablePeriod, postedOn?: string) =>
        leagueTables.table(league.id, scope, await leagueTables.parts(scope, period, now), { postedOn });
    const [best, table, players] = await Promise.all([
        tableOf("all", day),
        tableOf("season"),
        tables.playerCount(league.id, scope),
    ]);
    const html = resultsPost({ games, timeZone: league.timeZone, best: best.slice(0, 3).filter((r) => r.points > 0), table: table.slice(0, 10), players });
    const button = postButton(league, POST_BUTTON.results, "table");
    if (!(await posts.claimResults(league.id, day))) return "already";
    return send(league, bot, { kind: "RESULTS", day, part: 0 }, [], html, button, now);
}

async function runLeague(league: Channel, bot: BotApi, now: Date): Promise<PostOutcome[]> {
    const outcomes: PostOutcome[] = [];
    // Older posts are given up long before.
    const since = nextDay(localDay(now, league.timeZone), -7);
    const [posted, done] = await Promise.all([posts.days(league.id, "GAMES", since), posts.days(league.id, "RESULTS", since)]);
    for (const day of posted.filter((d) => !done.includes(d))) {
        const outcome = await postResults(league, bot, day, now);
        if (outcome) outcomes.push(outcome);
        // The refusal may have disconnected the league.
        if (outcome === "refused" && !(await leagues.connected(league.id)).length) return outcomes;
    }
    const slot = (await openSlots(league, now, "schedule")).find((s) => s.from <= now);
    if (slot) outcomes.push(await postGames(league, bot, slot, now, false));
    return outcomes;
}

/** One run of the timer: everything that is due, one league after another. Counts one outcome per post, or "nothing" per league. "failed": leagues with an error. */
export async function runDuePosts(bot: BotApi, now?: Date): Promise<Record<PostOutcome | "failed", number>> {
    const counts = { sent: 0, nothing: 0, already: 0, refused: 0, unknown: 0, failed: 0 };
    for (const { id } of await leagues.connected()) {
        try {
            // Read again: the leagues before it may have taken long, and this one may have changed.
            const [league] = await leagues.connected(id);
            if (!league) continue;
            // The clock is read again for each league: a long run must not post a game that has started.
            const outcomes = await runLeague(league, bot, now ?? new Date());
            for (const outcome of outcomes.length ? outcomes : ["nothing" as const]) counts[outcome]++;
        } catch (e) {
            counts.failed++;
            logError("channels.runDuePosts", e, { leagueId: id });
        }
    }
    return counts;
}

/** `day` is the one the page showed, from plannedPosts: a second click must not send the next day. "changed": other games are next now than on the page. */
export async function postNow(league: Channel, day: string, bot: BotApi, now: Date = new Date()): Promise<PostOutcome | "changed"> {
    if (league.chatId === null) return "refused";
    const [slot] = await openSlots(league, now, "now");
    if (slot?.day === day) return postGames(league, bot, slot, now, true);
    if ((await posts.days(league.id, "GAMES", day)).includes(day)) return "already";
    return slot ? "changed" : "nothing";
}

/** For the admin page: the next scheduled post, and what "Post now" would send. Null: no games within 7 days. */
export async function plannedPosts(league: Channel, now: Date = new Date()): Promise<{
    scheduled: { at: Date; games: PostGame[] } | null;
    now: { day: string; games: PostGame[] } | null;
}> {
    if (league.chatId === null) return { scheduled: null, now: null };
    const [[scheduled], [next]] = await Promise.all([openSlots(league, now, "schedule"), openSlots(league, now, "now")]);
    return {
        scheduled: scheduled ? { at: scheduled.from, games: scheduled.matches.map(toPostGame) } : null,
        now: next ? { day: next.day, games: next.matches.map(toPostGame) } : null,
    };
}
