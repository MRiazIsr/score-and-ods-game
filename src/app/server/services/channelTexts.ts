import { createTranslator } from "next-intl";
import ru from "../../../../messages/telegram.ru.json";
import { UNSAFE } from "../../lib/leagueName";
import type { TableRow } from "../db/repositories/channelTableRepository";
import { localDay, nextDay, zoneLabel } from "./channelSchedule";
import type { ScoreTuple } from "./ScoringService";

export interface PostGame { id: number; startsAt: Date; home: { abbrev: string; shortName: string }; away: { abbrev: string; shortName: string } }
export interface ResultGame extends PostGame {
    outcome: "finished" | "moved" | "cancelled" | "running";
    regulation: ScoreTuple | null;
    final: (ScoreTuple & { by: "OT" | "SO" }) | null;
}

const t = createTranslator({ locale: "ru", messages: ru, namespace: "post" });

export const POST_BUTTON = { games: t("gamesButton"), results: t("resultsButton") };

const TEAMS: Record<string, string> = {
    ANA: "Анахайм", BOS: "Бостон", BUF: "Баффало", CGY: "Калгари", CAR: "Каролина", CHI: "Чикаго", COL: "Колорадо",
    CBJ: "Коламбус", DAL: "Даллас", DET: "Детройт", EDM: "Эдмонтон", FLA: "Флорида", LAK: "Лос-Анджелес",
    MIN: "Миннесота", MTL: "Монреаль", NSH: "Нэшвилл", NJD: "Нью-Джерси", NYI: "Айлендерс", NYR: "Рейнджерс",
    OTT: "Оттава", PHI: "Филадельфия", PIT: "Питтсбург", SEA: "Сиэтл", SJS: "Сан-Хосе", STL: "Сент-Луис",
    TBL: "Тампа-Бэй", TOR: "Торонто", UTA: "Юта", VAN: "Ванкувер", VGK: "Вегас", WSH: "Вашингтон", WPG: "Виннипег",
};

export function teamName(team: { abbrev: string; shortName: string }): string {
    return TEAMS[team.abbrev] ?? team.shortName;
}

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

const matchUp = (g: PostGame) => `${escapeHtml(teamName(g.home))} – ${escapeHtml(teamName(g.away))}`;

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

function title(key: "games" | "results", games: PostGame[], timeZone: string): string {
    if (!isNight(games, timeZone)) return `🏒 <b>${t(key, { dates: dateRange(games, timeZone) })}</b>`;
    const [first, last] = [games[0].startsAt, games[games.length - 1].startsAt];
    const from = localDay(first, timeZone);
    const sameMonth = from.slice(0, 7) === localDay(last, timeZone).slice(0, 7);
    return `🏒 <b>${t(`${key}Night`, { from: sameMonth ? String(Number(from.slice(8))) : dayMonth(first, timeZone), to: dayMonth(last, timeZone) })}</b>`;
}

/** HTML for parse_mode "HTML". */
export function gamesPost(games: PostGame[], timeZone: string): string {
    const sorted = byStart(games);
    const night = isNight(sorted, timeZone);
    const days = new Map<string, string[]>();
    for (const g of sorted) {
        const date = night ? "" : dayMonth(g.startsAt, timeZone);
        if (!days.has(date)) days.set(date, []);
        days.get(date)!.push(`${clock(g.startsAt, timeZone)}  ${matchUp(g)}`);
    }
    const groups = [...days].map(([date, lines]) => (days.size > 1 ? [date, ...lines] : lines).join("\n"));
    return [title("games", sorted, timeZone), ...groups, t("footer", { zone: zoneLabel(timeZone, "ru-RU") })].join("\n\n");
}

function resultLine(g: ResultGame): string {
    // A finished game without a score is not expected; it reads as not finished rather than as a made-up score.
    if (g.outcome !== "finished" || !g.regulation) {
        return `${matchUp(g)} · ${t(g.outcome === "finished" ? "running" : g.outcome)}`;
    }
    const extra = g.final ? ` (${g.final.home}:${g.final.away} ${g.final.by === "OT" ? "ОТ" : "Б"})` : "";
    return `${matchUp(g)} <b>${g.regulation.home}:${g.regulation.away}</b>${extra}`;
}

export function resultsPost(r: { games: ResultGame[]; timeZone: string; best: TableRow[]; table: TableRow[]; players: number }): string {
    const sorted = byStart(r.games);
    const blocks = [title("results", sorted, r.timeZone), sorted.map(resultLine).join("\n")];
    if (r.players > 0) {
        if (r.best.length) blocks.push(t("best", { names: r.best.map((p) => `${unlinked(p.name)} +${p.points}`).join(", ") }));
        if (r.table.length) {
            blocks.push([`🏆 <b>${t("table")}</b>`, ...r.table.map((p) => `${p.place}. ${unlinked(p.name)} ${p.points}`)].join("\n"));
        }
        blocks.push(t("players", { count: String(r.players) }));
    }
    return blocks.join("\n\n");
}
