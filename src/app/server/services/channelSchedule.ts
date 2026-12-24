// Days are "YYYY-MM-DD" and times "HH:MM", both on the wall clock of the channel's zone.

export interface PostTimes { timeZone: string; gamesTime: string; resultsTime: string }

/** The games post of a day covers [from, to): from its own time to the time of the next one. */
export interface GamesSlot { day: string; from: Date; to: Date }

export const RESULTS_WAIT_MS = 6 * 3_600_000;

const DAY_MS = 24 * 3_600_000;

export function isTimeZone(value: string): boolean {
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

function zoneName(timeZone: string, locale: string, timeZoneName: "shortGeneric" | "shortOffset", at?: Date): string {
    const parts = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName }).formatToParts(at);
    return parts.find((p) => p.type === "timeZoneName")!.value;
}

export function zoneLabel(timeZone: string, locale: string): string {
    return zoneName(timeZone, locale, "shortGeneric");
}

export function utcOffset(timeZone: string, at: Date): string {
    // Zero is "GMT" in Node and "GMT+0" in Bun.
    return zoneName(timeZone, "en-US", "shortOffset", at).replace("GMT", "UTC").replace(/\+0$/, "");
}

/** The wall clock of the zone at the instant, written as if it were UTC. */
function wallClock(at: number, timeZone: string): string {
    const format = new Intl.DateTimeFormat("en-US", {
        timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    const p = Object.fromEntries(format.formatToParts(at).map((part) => [part.type, part.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`;
}

export function localDay(at: Date, timeZone: string): string {
    return wallClock(at.getTime(), timeZone).slice(0, 10);
}

/** A time skipped by the change to summer time moves on by the gap; a repeated one means the first. */
export function zonedInstant(day: string, time: string, timeZone: string): Date {
    const wall = Date.parse(`${day}T${time}:00Z`);
    // The instant under the offset in force a day earlier or later, so on either side of a change.
    const under = (probe: number) => wall - (Date.parse(wallClock(probe, timeZone)) - probe);
    const matches = (instant: number) => Date.parse(wallClock(instant, timeZone)) === wall;
    const before = under(wall - DAY_MS);
    const after = under(wall + DAY_MS);
    return new Date(!matches(before) && matches(after) ? after : before);
}

export function nextDay(day: string, days = 1): string {
    return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}

export function slotOf(day: string, t: PostTimes): GamesSlot {
    return { day, from: zonedInstant(day, t.gamesTime, t.timeZone), to: zonedInstant(nextDay(day), t.gamesTime, t.timeZone) };
}

export function currentSlot(now: Date, t: PostTimes): GamesSlot {
    let slot = slotOf(localDay(now, t.timeZone), t);
    while (now < slot.from) slot = slotOf(nextDay(slot.day, -1), t);
    return slot;
}

/** The first results time that comes at least 2 hours after the start of the last game. */
export function resultsDueAt(lastStart: Date, t: PostTimes): Date {
    const earliest = new Date(lastStart.getTime() + 2 * 3_600_000);
    let day = nextDay(localDay(earliest, t.timeZone), -1);
    while (zonedInstant(day, t.resultsTime, t.timeZone) < earliest) day = nextDay(day);
    return zonedInstant(day, t.resultsTime, t.timeZone);
}
