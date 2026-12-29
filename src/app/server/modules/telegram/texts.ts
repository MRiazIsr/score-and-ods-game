import { createTranslator } from "next-intl";
import ru from "../../../../../messages/telegram.ru.json";
import { type Sport, TOURNAMENT_CODES, TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { russianName, type TeamNames } from "@/app/server/modules/matches/teamNames";
import type { MatchView } from "@/app/server/services/matchView";
import { UNSAFE } from "@/app/lib/leagueName";
import type { TableRow } from "@/app/server/modules/leagues/table";
import { localDay, nextDay, zoneLabel } from "./schedule";
import type { ScoreTuple } from "@/app/server/modules/scoring/standard";

/** `id`: see wireId. */
export interface PostGame { id: number; tournament: TournamentCode; startsAt: Date; home: TeamNames; away: TeamNames }
export interface ResultGame extends PostGame {
    outcome: "finished" | "moved" | "cancelled" | "running";
    regulation: ScoreTuple | null;
    /** The scores after regulation time. */
    after: MatchView["after"];
}

const t = createTranslator({ locale: "ru", messages: ru, namespace: "post" });

export const POST_BUTTON = { games: t("gamesButton"), results: t("resultsButton") };

const NAME_MAX = 64;
const VISIBLE = /[^\s\p{C}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** `@username`, or first and last name; control and direction marks removed, at most 64 characters, "Игрок" when nothing is left. */
export function playerName(user: { username?: string; first_name: string; last_name?: string }): string {
    const raw = user.username ? `@${user.username}` : `${user.first_name} ${user.last_name ?? ""}`;
    let clean = raw.replace(UNSAFE, (c) => (/\s/.test(c) ? c : "")).replace(/\s+/g, " ").trim();
    // Only a username may lead with "@": typed into a name it would mention any channel.
    if (!user.username) clean = clean.replace(/^(?:[\s\p{C}\p{Default_Ignorable_Code_Point}\u2800]*@)+/u, "").trim();
    // By code points so no emoji is halved; the column's limit is counted in UTF-16 units here, which is stricter.
    let name = "";
    for (const char of clean) {
        if (name.length + char.length > NAME_MAX) break;
        name += char;
    }
    return VISIBLE.test(name) ? name.trim() : t("anonymous");
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Telegram links domains, commands, hashtags and mentions by itself; an invisible word joiner stops it. */
const unlinked = (name: string) =>
    escapeHtml(name.replace(/\.(?=[\p{L}\p{N}])|:(?=\/\/)|(?<![\p{L}\p{N}_])[/#$](?=[\p{L}\p{N}_])|(?<!^)@(?=\w)/gu, "$&\u2060"));

const BALL: Record<Sport, string> = { football: "⚽", hockey: "🏒" };
const sportOf = (g: PostGame) => TOURNAMENTS[g.tournament].sport;

const matchUp = (g: PostGame) => [g.home, g.away].map((team) => escapeHtml(russianName(sportOf(g), team))).join(" – ");

const byStart = <T extends PostGame>(games: T[]) => [...games].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

const dayMonth = (at: Date, timeZone: string) =>
    new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone }).format(at);

const clock = (at: Date, timeZone: string) =>
    new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(at);

/** Whether games in order of start are one evening that goes past midnight. Their times alone then show the order. */
function isNight(games: PostGame[], timeZone: string): boolean {
    const [first, last] = [games[0].startsAt, games[games.length - 1].startsAt];
    const end = clock(last, timeZone);
    return nextDay(localDay(first, timeZone)) === localDay(last, timeZone) && end < "12:00" && end < clock(first, timeZone);
}

/** "27 декабря", "26–27 декабря" or "31 декабря – 1 января" of games in order of start. */
function dateRange(games: PostGame[], timeZone: string): string {
    const first = games[0].startsAt;
    const last = games[games.length - 1].startsAt;
    const from = localDay(first, timeZone);
    const to = localDay(last, timeZone);
    if (from === to) return dayMonth(first, timeZone);
    // Built by hand: formatRange differs between Node and Bun.
    if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${dayMonth(last, timeZone)}`;
    return `${dayMonth(first, timeZone)} – ${dayMonth(last, timeZone)}`;
}

/** The games of each tournament, in the order of TOURNAMENTS. */
const byTournament = <T extends PostGame>(games: T[]) =>
    TOURNAMENT_CODES.map((code) => ({ code, games: games.filter((g) => g.tournament === code) })).filter((part) => part.games.length > 0);

/** The name of a tournament stands in the title when it is alone, and above its games when there are several. */
const heading = (code: TournamentCode) => `${BALL[TOURNAMENTS[code].sport]} <b>${t(`tournament.${code}`)}</b>`;

function title(key: "games" | "results", games: PostGame[], timeZone: string): string {
    const [{ code }, ...others] = byTournament(games);
    const [ball, league] = others.length ? ["🎯", t("tournament.several")] : [BALL[TOURNAMENTS[code].sport], t(`tournament.${code}`)];
    if (!isNight(games, timeZone)) return `${ball} <b>${t(key, { league, dates: dateRange(games, timeZone) })}</b>`;
    const [first, last] = [games[0].startsAt, games[games.length - 1].startsAt];
    const from = localDay(first, timeZone);
    const sameMonth = from.slice(0, 7) === localDay(last, timeZone).slice(0, 7);
    return `${ball} <b>${t(`${key}Night`, { league, from: sameMonth ? String(Number(from.slice(8))) : dayMonth(first, timeZone), to: dayMonth(last, timeZone) })}</b>`;
}

/** HTML for parse_mode "HTML". */
export function gamesPost(games: PostGame[], timeZone: string): string {
    const sorted = byStart(games);
    const night = isNight(sorted, timeZone);
    const dateOf = (g: PostGame) => (night ? "" : dayMonth(g.startsAt, timeZone));
    const dates = new Set(sorted.map(dateOf));
    const parts = byTournament(sorted);
    const blocks = parts.map(({ code, games: own }) => {
        const days = [...dates].map((date) => {
            const lines = own.filter((g) => dateOf(g) === date).map((g) => `${clock(g.startsAt, timeZone)}  ${matchUp(g)}`);
            return lines.length ? (dates.size > 1 ? [date, ...lines] : lines).join("\n") : null;
        });
        const text = days.filter((d) => d !== null).join("\n\n");
        return parts.length > 1 ? `${heading(code)}\n${text}` : text;
    });
    const footer = t(sorted.every((g) => sportOf(g) === "hockey") ? "footerHockey" : "footer", { zone: zoneLabel(timeZone, "ru-RU") });
    return [title("games", sorted, timeZone), ...blocks, footer].join("\n\n");
}

function resultLine(g: ResultGame): string {
    // A finished game without a score is not expected; it reads as not finished rather than as a made-up score.
    if (g.outcome !== "finished" || !g.regulation) {
        return `${matchUp(g)} · ${t(g.outcome === "finished" ? "running" : g.outcome)}`;
    }
    const extra = g.after.length ? ` (${g.after.map((a) => t(`after.${a.by}`, { score: `${a.home}:${a.away}` })).join(", ")})` : "";
    return `${matchUp(g)} <b>${g.regulation.home}:${g.regulation.away}</b>${extra}`;
}

export function resultsPost(r: { games: ResultGame[]; timeZone: string; best: TableRow[]; table: TableRow[]; players: number }): string {
    const sorted = byStart(r.games);
    const parts = byTournament(sorted);
    const blocks = [title("results", sorted, r.timeZone), ...parts.map(({ code, games }) => [...(parts.length > 1 ? [heading(code)] : []), ...games.map(resultLine)].join("\n"))];
    if (r.players > 0) {
        if (r.best.length) blocks.push(t("best", { names: r.best.map((p) => `${unlinked(p.name)} +${p.points}`).join(", ") }));
        if (r.table.length) {
            blocks.push([`🏆 <b>${t("table")}</b>`, ...r.table.map((p) => `${p.place}. ${unlinked(p.name)} ${p.points}`)].join("\n"));
        }
        blocks.push(t("players", { count: String(r.players) }));
    }
    return blocks.join("\n\n");
}
