import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { currentIsoWeek } from "@/app/server/services/isoWeek";
import type { NhlWeek } from "@/app/server/modules/nhl/types";

// Dates here are the NHL's own ones, "YYYY-MM-DD" in US Eastern time.

const WEEK_MS = 7 * 24 * 3_600_000;

export function mondayOf(date: string): string {
    return currentIsoWeek(new Date(date)).start.toISOString().slice(0, 10);
}

/** NHL has no rounds, so a round is a week. Week 1 holds the first regular season game. */
export function nhlWeek(gameDate: string, seasonStart: string): number {
    return (Date.parse(mondayOf(gameDate)) - Date.parse(mondayOf(seasonStart))) / WEEK_MS + 1;
}

export function dayIn(timeZone: string, now: Date): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const nhlToday = (now: Date = new Date()): string => dayIn(TOURNAMENTS.NHL.timeZone, now);

/** The asked week if it exists, else the first one that is not over yet, else the last one. Null when there are none. */
export function pickWeek(weeks: NhlWeek[], today: string, asked?: string): NhlWeek | null {
    return (
        weeks.find((w) => String(w.week) === asked) ??
        weeks.find((w) => w.start >= mondayOf(today)) ??
        weeks.at(-1) ??
        null
    );
}
