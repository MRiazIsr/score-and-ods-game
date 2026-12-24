import { z } from "zod";
import { UNSAFE } from "@/app/lib/leagueName";
import { TOURNAMENT_CODES, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { prizeRepository, type Period, type PeriodChange, type PrizeLeague, type PrizePart } from "../db/repositories/prizeRepository";
import { addDays, leagueDay, seasonIsOver, weekOf, winners, type Prize } from "./leaguePrizes";
import { kept } from "./tableCache";

// Setting the prizes up and showing them. The rules are in docs/superpowers/specs/2026-12-24-league-prizes-design.md.

export const PRIZE_TEXT_MAX = 80;
export const PRIZE_NOTE_MAX = 200;
export const PRIZES_MAX = 10;
export const PLACE_MAX = 100;
const HOLDERS_SHOWN = 5;

const Row = z.object({ from: z.number().int(), to: z.number().int(), text: z.string().max(500) });
export const PrizeInput = z.object({
    kind: z.enum(["WEEK", "SEASON", "DATES"]),
    tournament: z.enum(TOURNAMENT_CODES as [TournamentCode, ...TournamentCode[]]).optional(),
    repeats: z.boolean().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    rows: z.array(Row).max(50),
    bottom: z.object({ place: z.number().int(), text: z.string().max(500) }).nullable(),
});
export type PrizeInput = z.infer<typeof PrizeInput>;
export type PrizeRefusal = "places" | "text" | "empty" | "tooMany" | "dates" | "tournament" | "seasonOver";

const clean = (text: string) => text.replace(/\s+/g, " ").replace(UNSAFE, "").trim();

export function readPrizes({ rows, bottom }: PrizeInput): Prize[] | PrizeRefusal {
    const top = [...rows].sort((a, b) => a.from - b.from);
    if (!top.length && !bottom) return "empty";
    if (top.length > PRIZES_MAX) return "tooMany";
    const places = top.every((r, i) => r.from >= 1 && r.to >= r.from && r.to <= PLACE_MAX && (i === 0 || r.from > top[i - 1].to));
    if (!places || (bottom && (bottom.place < 1 || bottom.place > PLACE_MAX))) return "places";
    const prizes: Prize[] = top.map(({ from, to, text }) => ({ from, to, text: clean(text) }));
    if (bottom) prizes.push({ fromBottom: bottom.place, text: clean(bottom.text) });
    return prizes.every((p) => p.text && p.text.length <= PRIZE_TEXT_MAX) ? prizes : "text";
}

/** `today` in the calendar of the period; `season`: the one that is running, of a season period only. */
interface Now { today: string; season: string | null }
type Target = { kind: PrizeInput["kind"]; tournament?: TournamentCode };

/** The period that prizes of this kind can still be changed in. One that has ended is left as it was. */
function running(periods: Period[], { kind, tournament }: Target, { today, season }: Now): Period | undefined {
    return periods.find((p) => {
        if (p.kind !== kind) return false;
        if (kind === "SEASON") return p.tournament === tournament && p.season === season;
        return p.to === null || p.to >= today;
    });
}

/** The weeks of a repeating row that have ended, as a row of their own with the prizes they had. */
function endedWeeks(week: Period, monday: string) {
    if (week.kind !== "WEEK" || week.from >= monday) return [];
    const { kind, from, tournament, season, prizes } = week;
    return [{ kind, from, to: addDays(monday, -1), tournament, season, prizes }];
}

export function saveChange(periods: Period[], input: PrizeInput, prizes: Prize[], now: Now): PeriodChange | "dates" {
    const found = running(periods, input, now);
    const fresh = { kind: input.kind, tournament: null, season: null, prizes };
    if (input.kind === "SEASON") {
        return found
            ? { update: [{ id: found.id, data: { prizes } }] }
            : { create: [{ ...fresh, from: now.today, to: null, tournament: input.tournament ?? null, season: now.season }] };
    }
    if (input.kind === "WEEK") {
        const { from, to: sunday } = weekOf(now.today);
        const to = input.repeats ? null : sunday;
        if (!found) return { create: [{ ...fresh, from, to }] };
        const ended = endedWeeks(found, from);
        return ended.length
            ? { create: ended, update: [{ id: found.id, data: { from, to, prizes } }] }
            : { update: [{ id: found.id, data: { to, prizes } }] };
    }
    // Own dates that have begun cannot move.
    if (found && found.from <= now.today) return { update: [{ id: found.id, data: { prizes } }] };
    const { from, to } = input;
    if (!from || !to || from < now.today || to < from || to > addDays(from, 365)) return "dates";
    return found ? { update: [{ id: found.id, data: { from, to, prizes } }] } : { create: [{ ...fresh, from, to }] };
}

/** Switches the running prizes off: a contest of own dates is called off without winners. */
export function removeChange(periods: Period[], target: Target, now: Now): PeriodChange {
    const found = running(periods, target, now);
    if (!found) return {};
    const ended = endedWeeks(found, weekOf(now.today).from);
    return { ...(ended.length && { create: ended }), remove: [found.id] };
}

/** The running season of the tournament, or null when it is over or not loaded. */
async function openSeason(tournament: TournamentCode, now: Date): Promise<string | null> {
    const current = await prizeRepository.currentSeason(tournament);
    if (!current) return null;
    const games = await prizeRepository.seasonGames(tournament, current.season);
    return seasonIsOver(games, leagueDay(now, tournament === "NHL"), current.endDate) ? null : current.season;
}

/** What the change needs to know, or why there can be none. */
async function context(leagueId: string, target: Target, now: Date): Promise<Now | "tournament" | "seasonOver"> {
    const league = await prizeRepository.league(leagueId);
    if (!league) return "tournament";
    if (target.kind !== "SEASON") return { today: leagueDay(now, league.tournaments.includes("NHL")), season: null };
    if (!target.tournament || !league.tournaments.includes(target.tournament)) return "tournament";
    const season = await openSeason(target.tournament, now);
    return season === null ? "seasonOver" : { today: leagueDay(now, target.tournament === "NHL"), season };
}

export async function savePrizes(leagueId: string, ownerId: string, input: PrizeInput, now: Date = new Date()):
    Promise<PrizeRefusal | "notOwner" | null> {
    const prizes = readPrizes(input);
    if (typeof prizes === "string") return prizes;
    const at = await context(leagueId, input, now);
    if (typeof at === "string") return at;
    let refused: "dates" | null = null;
    const own = await prizeRepository.change(leagueId, ownerId, (periods) => {
        const change = saveChange(periods, input, prizes, at);
        if (typeof change !== "string") return change;
        refused = change;
        return {};
    });
    return own ? refused : "notOwner";
}

export async function removePrizes(leagueId: string, ownerId: string, target: Target, now: Date = new Date()):
    Promise<PrizeRefusal | "notOwner" | null> {
    const at = await context(leagueId, target, now);
    if (typeof at === "string") return at;
    return (await prizeRepository.change(leagueId, ownerId, (periods) => removeChange(periods, target, at))) ? null : "notOwner";
}

/** False when the text is too long or the league is not the owner's. */
export async function savePrizeNote(leagueId: string, ownerId: string, raw: string): Promise<boolean> {
    const note = clean(raw);
    return note.length <= PRIZE_NOTE_MAX && prizeRepository.setNote(leagueId, ownerId, note || null);
}

/** A running period with its places as they are now. */
export interface PrizePeriodNow {
    id: string;
    kind: Period["kind"];
    tournament: TournamentCode | null;
    /** Of a week or own dates. */
    from: string | null;
    to: string | null;
    /** `holders`: who is on these places now, the first few; `more`: how many besides. */
    prizes: { prize: Prize; holders: string[]; more: number }[];
    /** Who is on the place from the bottom. It stays on the server. */
    bottomUserId: string | null;
}

async function periodNow(leagueId: string, league: PrizeLeague, period: Period, now: Date): Promise<PrizePeriodNow | null> {
    const { id, kind, tournament, prizes } = period;
    let from: string | null = null;
    let to: string | null = null;
    let part: PrizePart | null;
    if (kind === "SEASON") {
        if (await openSeason(tournament!, now) !== period.season) return null;
        part = { tournament: tournament!, season: period.season! };
    } else {
        const today = leagueDay(now, league.tournaments.includes("NHL"));
        if (period.to !== null && period.to < today) return null; // ended, waits to be closed
        const days = kind === "WEEK" ? weekOf(today) : { from: period.from, to: period.to! };
        ({ from, to } = days);
        part = days.from > today ? null : days;
    }

    const won = part ? winners(await prizeRepository.ranking(leagueId, league, part), prizes) : [];
    return {
        id, kind, tournament, from, to,
        prizes: prizes.map((prize) => {
            // Each prize has one text and its own places, so these tell its winners apart.
            const holders = won.filter((w) => "fromBottom" in prize ? w.fromBottom : !w.fromBottom && w.place >= prize.from && w.place <= prize.to);
            return { prize, holders: holders.slice(0, HOLDERS_SHOWN).map((w) => w.player.name), more: Math.max(0, holders.length - HOLDERS_SHOWN) };
        }),
        bottomUserId: won.find((w) => w.fromBottom)?.player.userId ?? null,
    };
}

const ORDER = ["WEEK", "DATES", "SEASON"];

/** The running prizes of a league, up to 30 seconds old, like the table. */
export function runningPrizes(leagueId: string, now: Date = new Date()): Promise<PrizePeriodNow[]> {
    return kept(leagueId, "prizes", now, async () => {
        const league = await prizeRepository.league(leagueId);
        if (!league) return [];
        const periods = await prizeRepository.periods(leagueId);
        const found = await Promise.all(periods.map((p) => periodNow(leagueId, league, p, now)));
        return found.filter((p) => p !== null).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    });
}

/** For the players: the dates written out, and no user ids. */
export async function prizeView(leagueId: string, locale: string, now: Date = new Date()) {
    const date = new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
    const text = (day: string | null) => day && date.format(new Date(day));
    return (await runningPrizes(leagueId, now)).map(({ id, kind, tournament, from, to, prizes }) =>
        ({ id, kind, tournament, from: text(from), to: text(to), prizes }));
}
export type PrizeView = Awaited<ReturnType<typeof prizeView>>;

/** For the form of the owner: what can still be changed. */
export async function prizeSettings(leagueId: string, now: Date = new Date()) {
    const league = await prizeRepository.league(leagueId);
    if (!league) return null;
    const today = leagueDay(now, league.tournaments.includes("NHL"));
    const seasons = await Promise.all(league.tournaments.map(async (code) => ({ code, season: await openSeason(code, now) })));
    const open = seasons.filter((s) => s.season !== null);
    const periods = await prizeRepository.periods(leagueId);
    const found = [
        running(periods, { kind: "WEEK" }, { today, season: null }),
        running(periods, { kind: "DATES" }, { today, season: null }),
        ...open.map((s) => running(periods, { kind: "SEASON", tournament: s.code }, { today, season: s.season })),
    ].filter((p) => p !== undefined);
    return { note: league.note, today, periods: found, seasonTournaments: open.map((s) => s.code) };
}
export type PrizeSettings = NonNullable<Awaited<ReturnType<typeof prizeSettings>>>;
