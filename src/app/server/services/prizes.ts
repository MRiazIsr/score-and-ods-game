import { z } from "zod";
import { UNSAFE } from "@/app/lib/leagueName";
import { isPrizePicture } from "@/app/lib/leaguePictures";
import { TOURNAMENT_CODES, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { prizeRepository, type Award, type Period, type PeriodChange, type PrizeLeague, type PrizePart } from "../db/repositories/prizeRepository";
import { addDays, leagueDay, seasonIsOver, weekOf, winners, type Prize } from "./leaguePrizes";
import { removePicture } from "./pictureStorage";
import { kept } from "./tableCache";

// Setting the prizes up and showing them. The rules are in docs/superpowers/specs/2026-12-24-league-prizes-design.md.

export const PRIZE_TEXT_MAX = 80;
export const PRIZE_NOTE_MAX = 200;
export const PRIZES_MAX = 10;
export const PLACE_MAX = 100;
const HOLDERS_SHOWN = 5;

const Row = z.object({ from: z.number().int(), to: z.number().int(), text: z.string(), picture: z.string().optional() });
export const PrizeInput = z.object({
    kind: z.enum(["WEEK", "SEASON", "DATES"]),
    tournament: z.enum(TOURNAMENT_CODES as [TournamentCode, ...TournamentCode[]]).optional(),
    repeats: z.boolean().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    rows: z.array(Row).max(50),
    bottom: z.object({ place: z.number().int(), text: z.string(), picture: z.string().optional() }).nullable(),
});
export type PrizeInput = z.infer<typeof PrizeInput>;
/** `twice`: the first place that two prizes have. */
export type PrizeRefusal = "place" | "placeOrder" | { twice: number } | "text" | "empty" | "tooMany" | "dates" | "tournament" | "seasonOver";

const clean = (text: string) => text.replace(/\s+/g, " ").replace(UNSAFE, "").trim();

export function readPrizes({ rows, bottom }: PrizeInput): Prize[] | PrizeRefusal {
    const top = [...rows].sort((a, b) => a.from - b.from);
    if (!top.length && !bottom) return "empty";
    if (top.length > PRIZES_MAX) return "tooMany";
    const places = [...top.flatMap((r) => [r.from, r.to]), ...(bottom ? [bottom.place] : [])];
    if (places.some((place) => place < 1 || place > PLACE_MAX)) return "place";
    if (top.some((r) => r.to < r.from)) return "placeOrder";
    const twice = top.find((r, i) => i > 0 && r.from <= top[i - 1].to);
    if (twice) return { twice: twice.from };
    const shown = ({ text, picture }: { text: string; picture?: string }) => ({ text: clean(text), ...(picture && { picture }) });
    const prizes: Prize[] = top.map((r) => ({ from: r.from, to: r.to, ...shown(r) }));
    if (bottom) prizes.push({ fromBottom: bottom.place, ...shown(bottom) });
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
    if (!Array.isArray(prizes)) return prizes;
    if (prizes.some((p) => p.picture && !isPrizePicture(p.picture, leagueId))) return "notOwner";
    const at = await context(leagueId, input, now);
    if (typeof at === "string") return at;
    let refused: "dates" | null = null;
    const pictures = await prizeRepository.change(leagueId, ownerId, (periods) => {
        const change = saveChange(periods, input, prizes, at);
        if (typeof change !== "string") return change;
        refused = change;
        return {};
    });
    await Promise.all((pictures ?? []).map(removePicture));
    return pictures ? refused : "notOwner";
}

export async function removePrizes(leagueId: string, ownerId: string, target: Target, now: Date = new Date()):
    Promise<PrizeRefusal | "notOwner" | null> {
    const at = await context(leagueId, target, now);
    if (typeof at === "string") return at;
    const pictures = await prizeRepository.change(leagueId, ownerId, (periods) => removeChange(periods, target, at));
    await Promise.all((pictures ?? []).map(removePicture));
    return pictures ? null : "notOwner";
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

/** How many cups of places 1, 2 and 3 and how many candies a player has collected in a league. */
export interface Marks { cups: [number, number, number]; candies: number }

/** By user id, up to 30 seconds old, like the table. */
export function leagueMarks(leagueId: string, now: Date = new Date()): Promise<Record<string, Marks>> {
    return kept(leagueId, "marks", now, async () => {
        const marks: Record<string, Marks> = {};
        for (const { userId, place, fromBottom, count } of await prizeRepository.markCounts(leagueId)) {
            const mine = (marks[userId] ??= { cups: [0, 0, 0], candies: 0 });
            if (fromBottom) mine.candies += count;
            else mine.cups[place - 1] += count;
        }
        return marks;
    });
}

/** A winner is told for this long, also when a later period has closed meanwhile. */
const WON_SHOWN_MS = 30 * 24 * 3_600_000;

const written = (locale: string) => {
    const format = new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
    return {
        day: (day: string | null) => day && format.format(new Date(day)),
        days: (from: string, to: string) => format.formatRange(new Date(from), new Date(to)),
    };
};

/** What an award was for: a season has its tournament, the others their days. */
const periodOf = ({ kind, tournament, from, to }: Award, date: ReturnType<typeof written>) =>
    ({ kind, tournament, days: kind === "SEASON" ? null : date.days(from, to) });

/** For the players: the running prizes, the last winners, and what the viewer has won. No user ids. */
export async function prizeView(leagueId: string, locale: string, viewerId: string | null, now: Date = new Date()) {
    const date = written(locale);
    const [running, last, won] = await Promise.all([
        runningPrizes(leagueId, now),
        prizeRepository.lastAwards(leagueId),
        viewerId ? prizeRepository.awardsSince(leagueId, viewerId, new Date(now.getTime() - WON_SHOWN_MS)) : [],
    ]);
    const periods = running.map(({ id, kind, tournament, from, to, prizes }) =>
        ({ id, kind, tournament, from: date.day(from), to: date.day(to), prizes }));

    const groups = new Map<string, Award[]>();
    for (const a of last) groups.set(`${a.kind} ${a.tournament}`, [...(groups.get(`${a.kind} ${a.tournament}`) ?? []), a]);
    const winners = [...groups.entries()]
        .sort(([, a], [, b]) => ORDER.indexOf(a[0].kind) - ORDER.indexOf(b[0].kind))
        .map(([key, list]) => ({
            key,
            ...periodOf(list[0], date),
            list: list.map((a) => ({ name: a.name, place: a.place, fromBottom: a.fromBottom, prize: a.prize, mine: a.userId === viewerId })),
        }));

    return {
        periods,
        winners,
        won: won.map((a) => ({ id: a.id, place: a.place, fromBottom: a.fromBottom, prize: a.prize, ...periodOf(a, date) })),
        // "How to get the prize" is for the winners only.
        note: won.length ? (await prizeRepository.league(leagueId))?.note ?? null : null,
    };
}
export type PrizeView = Awaited<ReturnType<typeof prizeView>>;

/** A name in the form of a Telegram username, "@…" of 4 to 32 characters. */
const USERNAME = /^@[A-Za-z]\w{3,31}$/;

/** For the owner: all winners, those still to be handed over first. */
export async function prizeWinners(leagueId: string, ownerId: string, locale: string) {
    const date = written(locale);
    return (await prizeRepository.awardsForOwner(leagueId, ownerId)).map((a) => ({
        id: a.id,
        name: a.name,
        // Only for a Telegram player: the "@name" of a site account is not a Telegram one.
        chat: a.telegram && USERNAME.test(a.name) ? `https://t.me/${a.name.slice(1)}` : null,
        mail: a.email,
        place: a.place,
        fromBottom: a.fromBottom,
        prize: a.prize,
        ...periodOf(a, date),
        handed: a.handedAt && date.day(a.handedAt.toISOString()),
    }));
}
export type PrizeWinner = Awaited<ReturnType<typeof prizeWinners>>[number];

export const markHanded = (leagueId: string, ownerId: string, awardId: string, handed: boolean) =>
    prizeRepository.setHanded(leagueId, ownerId, awardId, handed);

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
