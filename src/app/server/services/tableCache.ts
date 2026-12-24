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
interface Kept { until: number; table: Promise<Table> }

// On globalThis, because Next.js gives routes and server actions their own copies of a module.
const shared = globalThis as unknown as { channelTables?: Map<string, Kept> };
const tables = shared.channelTables ??= new Map();

/** The table that `load` gives, or the one it gave up to 30 seconds ago. An error is not kept. */
export function keptTable(leagueId: string, period: TablePeriod, now: Date, load: () => Promise<Table>): Promise<Table> {
    const key = `${leagueId} ${period}`;
    const at = now.getTime();
    const found = tables.get(key);
    if (found && found.until > at) return found.table;

    for (const [old, { until }] of tables) if (until <= at) tables.delete(old);
    const kept = { until: at + KEEP_MS, table: load() };
    tables.set(key, kept);
    kept.table.catch(() => {
        if (tables.get(key) === kept) tables.delete(key);
    });
    return kept.table;
}

/** Call it after a change that must be seen at once. */
export function forgetTables(leagueId: string): void {
    for (const period of ["week", "season", "all"]) tables.delete(`${leagueId} ${period}`);
}
