import type { MatchStatus } from "@prisma/client";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { dayIn, mondayOf } from "./nhlWeek";

// The rules of the prizes of a league, see docs/superpowers/specs/2026-12-24-league-prizes-design.md
// Days are "YYYY-MM-DD": the NHL's own date (US Eastern) for the NHL, UTC for football.

/** `picture`: its name in the storage. */
export type Prize = { text: string; picture?: string } & ({ from: number; to: number } | { fromBottom: number });

export interface Winner<T> { place: number; fromBottom: boolean; text: string; player: T }

/** `table`: only those who take part, best first. Top places in order, the one from the bottom last. */
export function winners<T extends { points: number }>(table: T[], prizes: Prize[]): Winner<T>[] {
    const top = prizes.flatMap((p) => ("from" in p ? [p] : [])).sort((a, b) => a.from - b.from);
    const prizeOf = (place: number) => top.find((p) => p.from <= place && place <= p.to);

    const won: Winner<T>[] = [];
    table.forEach((player, i) => {
        const prize = prizeOf(i + 1);
        if (prize && player.points > 0) won.push({ place: i + 1, fromBottom: false, text: prize.text, player });
    });
    for (const prize of prizes) {
        if (!("fromBottom" in prize)) continue;
        const place = table.length - prize.fromBottom + 1;
        if (place >= 1 && !prizeOf(place)) won.push({ place, fromBottom: true, text: prize.text, player: table[place - 1] });
    }
    return won;
}

/**
 * Those who can get a prize, in the same order. A player of the widget needs an email, and of several with one email only the best counts.
 * Nobody is told that an email is already used: strangers could find out who plays, or block somebody's prizes.
 */
export function forPrizes<T extends { widget: boolean; email: string | null }>(ranking: T[]): T[] {
    const seen = new Set<string>();
    return ranking.filter(({ widget, email }) => {
        if (!widget) return true;
        if (!email || seen.has(email)) return false;
        seen.add(email);
        return true;
    });
}

/** What decides the order of a table. Those equal in all of it share a place. */
export interface Standing { points: number; exact: number; difference: number; outcome: number }

/** The places that the group of the player at `index` shares, "100–200", or the one place. */
export function placeRange(table: Standing[], index: number): string {
    const me = table[index];
    const equal = (i: number) => {
        const other = table[i];
        return other !== undefined && other.points === me.points && other.exact === me.exact
            && other.difference === me.difference && other.outcome === me.outcome;
    };
    let first = index;
    let last = index;
    while (equal(first - 1)) first--;
    while (equal(last + 1)) last++;
    return first === last ? `${first + 1}` : `${first + 1}–${last + 1}`;
}

const DAY_MS = 24 * 3_600_000;
export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/** Today for the periods of a league: a day is over when it is over for all its tournaments, for the NHL after the night games. */
export function leagueDay(now: Date, codes: readonly TournamentCode[]): string {
    return codes.map((code) => dayIn(TOURNAMENTS[code].timeZone, now)).sort()[0] ?? dayIn("UTC", now);
}

export function weekOf(day: string): { from: string; to: string } {
    const from = mondayOf(day);
    return { from, to: addDays(from, 6) };
}

/** A week or own dates. From this moment their prizes are fixed. */
export function periodIsOver(lastDay: string, now: Date, codes: readonly TournamentCode[]): boolean {
    return leagueDay(now, codes) > lastDay;
}

/**
 * Whether the winners can be fixed. `scored`: no prediction of the game waits for points.
 * A postponed game does not hold the period: it counts in the one it is moved to.
 */
export function periodCanClose(lastDay: string, games: { status: MatchStatus; scored: boolean }[], now: Date, codes: readonly TournamentCode[]): boolean {
    if (!periodIsOver(lastDay, now, codes)) return false;
    const stuckLongEnough = periodIsOver(lastDay, new Date(now.getTime() - 2 * DAY_MS), codes);
    return stuckLongEnough || games.every((g) => g.status === "CANCELED" || g.status === "POSTPONED" || (g.status === "FINISHED" && g.scored));
}

/**
 * The season of a tournament: it has a finished game, and every game that was not cancelled is more than 7 days old.
 * So a postponed game that is never played does not hold it for ever. For football its end date must have passed too,
 * because of the longer breaks: give it, or null when unknown. Leave it out for the NHL.
 */
export function seasonIsOver(games: { status: MatchStatus; day: string }[], today: string, footballEndDate?: string | null): boolean {
    if (footballEndDate !== undefined && (footballEndDate === null || today <= footballEndDate)) return false;
    const weekAgo = addDays(today, -7);
    return games.some((g) => g.status === "FINISHED") && games.every((g) => g.status === "CANCELED" || g.day < weekAgo);
}
