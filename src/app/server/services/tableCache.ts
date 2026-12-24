import type { TableRow } from "../db/repositories/channelTableRepository";

/**
 * Keeps the table of a league for 30 seconds: after a results post thousands of players open it
 * within minutes, and for a big league one query takes more than half a second.
 *
 * In memory on purpose, like lib/rateLimit.ts: the app is one process, so one process sees every
 * request and every hidden player. With replicas `forgetTables` would reach only one of them.
 * The timer script is another process; it reads the table from the database.
 */
const KEEP_MS = 30_000;

export type TablePeriod = "week" | "season" | "all";

/** The whole table, best first. `players` can be more than the rows: a week without games has none. */
interface Table { rows: TableRow[]; players: number }
interface Kept { until: number; value: Promise<unknown> }

// On globalThis, because Next.js gives routes and server actions their own copies of a module.
const shared = globalThis as unknown as { channelTables?: Map<string, Kept> };
const tables = shared.channelTables ??= new Map();

/** What `load` gives, or what it gave up to 30 seconds ago. An error is not kept. */
export function kept<T>(leagueId: string, what: TablePeriod | "prizes" | "marks", now: Date, load: () => Promise<T>): Promise<T> {
    const key = `${leagueId} ${what}`;
    const at = now.getTime();
    const found = tables.get(key);
    if (found && found.until > at) return found.value as Promise<T>;

    for (const [old, { until }] of tables) if (until <= at) tables.delete(old);
    const entry = { until: at + KEEP_MS, value: load() };
    tables.set(key, entry);
    entry.value.catch(() => {
        if (tables.get(key) === entry) tables.delete(key);
    });
    return entry.value;
}

export const keptTable = (leagueId: string, period: TablePeriod, now: Date, load: () => Promise<Table>) => kept(leagueId, period, now, load);

/** Call it after a change that must be seen at once. */
export function forgetTables(leagueId: string): void {
    for (const what of ["week", "season", "all", "prizes", "marks"]) tables.delete(`${leagueId} ${what}`);
}
