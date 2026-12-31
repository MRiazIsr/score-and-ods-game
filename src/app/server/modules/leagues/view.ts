import type { MatchStatus, User } from "@prisma/client";
import type { Locale } from "@/i18n/request";
import type { Channel } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelPostRepository } from "@/app/server/db/repositories/channelPostRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { prizeRepository } from "@/app/server/db/repositories/prizeRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import type { ScoreBoardEntry } from "@/app/server/modules/competitions/types";
import { wireId } from "@/app/server/modules/matches";
import { russianName } from "@/app/server/modules/matches/teamNames";
import type { ScoringRules } from "@/app/server/modules/scoring";
import { placeRange } from "@/app/server/services/leaguePrizes";
import type { MatchView, TeamView } from "@/app/server/services/matchView";
import { leagueMarks, runningPrizes, type Marks } from "@/app/server/services/prizes";
import { keptTable, type TablePeriod } from "@/app/server/services/tableCache";
import { leagueTables, type TableRow } from "./table";
import { TOURNAMENTS, type TournamentCode } from "./tournaments";

// What the site, the widget and the mini app show of a league: its games and its table.

export interface PickInput { gameId: number; home: number; away: number }
export const PAST_MS = 7 * 24 * 3_600_000;
const OVER: MatchStatus[] = ["FINISHED", "CANCELED", "POSTPONED"];
const TABLE_LIMIT = 100;
/** The mini app shows fewer: the first places, the one that gets the prize from the bottom, and the player's own. */
const SHORT_TABLE = 20;

/** A match as the mini app and the widget get it, with the points its league gives. */
export function toLeagueGame(match: MatchView, { tournaments, rules }: { tournaments: TournamentCode[]; rules: ScoringRules }, lang: Locale = "ru") {
    const { startsAt, status, open, home, away, score, after, pick, points, sport } = match;
    const named = (team: TeamView) => ({ name: lang === "ru" ? russianName(sport, team) : team.name, logo: team.crest });
    return {
        id: wireId(match), startsAt, status, open, home: named(home), away: named(away),
        regulation: status === "FINISHED" ? score : null,
        /** Of hockey only: the texts know overtime and the shootout. */
        final: after.find((a): a is typeof a & { by: "OT" | "SO" } => a.by === "OT" || a.by === "SO") ?? null,
        pick,
        points: points === null ? null : rules.score(pick!, score!),
        ...(tournaments.length > 1 && { tournament: TOURNAMENTS[match.tournament].name as string }),
    };
}
export type LeagueGame = ReturnType<typeof toLeagueGame>;

/** `games` in order of start: the open ones and those in play first, then the finished ones, newest first. */
export const overLast = <T extends { status: MatchStatus }>(games: T[]): T[] =>
    [...games.filter((g) => !OVER.includes(g.status)), ...games.filter((g) => OVER.includes(g.status)).reverse()];

/** Of a channel league: all games that are not over, and those of the last week. */
export async function postedGames(league: Pick<Channel, "id" | "tournaments" | "rules">, userId: string | null, now: Date, lang?: Locale): Promise<LeagueGame[]> {
    const found = await channelPostRepository.posted(league, new Date(now.getTime() - PAST_MS), userId, now);
    return overLast(found.map((match) => toLeagueGame(match, league, lang)));
}

/** One table for the mini app, the widget and the site, up to 30 seconds old. `only`: one tournament instead of the sum. */
const fullTable = (leagueId: string, period: TablePeriod, now: Date, only?: TournamentCode) =>
    keptTable(leagueId, `${period} ${only ?? ""}`, now, async () => {
        const league = await prizeRepository.league(leagueId);
        if (!league) return { rows: [], players: 0 };
        const parts = await leagueTables.parts(league, period, now, only);
        // In a channel a week without matches has no table.
        const rows = league.channel && !parts.length ? [] : await leagueTables.table(leagueId, league, parts);
        return { rows, players: league.channel ? await channelTableRepository.playerCount(leagueId, league) : rows.length };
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

/** Of a league without Telegram where the owner chooses the games: those a member can still predict. */
export const chosenGames = async (league: Pick<Channel, "id" | "tournaments">, userId: string, now: Date = new Date()) =>
    (await channelPostRepository.posted(league, now, userId, now, true)).filter((m) => m.open);

/** For the page of the league on the site: the same table, and the posted games a member can still predict. */
export async function channelLeagueOnSite(league: Pick<Channel, "id" | "tournaments">, userId: string, period: TablePeriod, now: Date = new Date(), only?: TournamentCode) {
    const [table, posted] = await Promise.all([
        tableOnSite(league.id, userId, period, now, only),
        channelPostRepository.posted(league, now, userId, now),
    ]);
    return { ...table, games: posted.filter((m) => m.open) };
}
