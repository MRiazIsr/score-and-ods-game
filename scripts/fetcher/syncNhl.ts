import axios from "axios";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { nhlToday } from "@/app/server/services/nhlWeek";
import { parseSchedule, type NhlSchedulePage } from "./nhlSchedule";

/** Answers with the 7 days from a date, "YYYY-MM-DD". */
export type GetSchedule = (date: string) => Promise<unknown>;
type Store = Pick<typeof nhlRepository, "currentSeason" | "oldestSync" | "save" | "cancelMissing" | "scoreFinished">;

const DAY_MS = 24 * 3_600_000;

export const getNhlSchedule: GetSchedule = async (date) =>
    (await axios.get<unknown>(`https://api-web.nhle.com/v1/schedule/${date}`, { timeout: 30_000 })).data;

const shift = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

/** All pages of the season that `today` belongs to. In June `next` already points to the next season, so playoffEnd is the limit. */
async function loadSeason(get: GetSchedule, today: string): Promise<NhlSchedulePage[]> {
    const { seasonStart, playoffEnd } = parseSchedule(await get(today));
    const pages: NhlSchedulePage[] = [];
    let date: string | null = seasonStart;
    while (date && date <= playoffEnd) {
        const page = parseSchedule(await get(date));
        pages.push(page);
        if (page.next && page.next <= date) throw new Error(`NHL schedule does not move on from ${date}`);
        date = page.next;
    }
    return pages;
}

async function loadAround(get: GetSchedule, today: string): Promise<NhlSchedulePage[]> {
    const pages: NhlSchedulePage[] = [];
    for (const days of [-7, 0, 7]) pages.push(parseSchedule(await get(shift(today, days))));
    return pages;
}

/** Whether a game that is not on these pages is really gone from the schedule. */
function isWholeSeason(pages: NhlSchedulePage[]): boolean {
    const last = pages.at(-1);
    return last !== undefined && last.lastDate >= last.seasonEnd && pages.every((p) => p.complete);
}

/** The weeks around today every hour, and once a day the whole season after them, so its failure does not hold back new results. */
export async function syncNhl(get: GetSchedule, store: Store = nhlRepository, now: Date = new Date()): Promise<void> {
    const today = nhlToday(now);

    /** Saves the pages and awards points. */
    const apply = async (pages: NhlSchedulePage[], mayCancel: boolean) => {
        const games = pages.flatMap((p) => p.games);
        const teams = new Map(pages.flatMap((p) => p.teams).map((t) => [t.id, t]));
        await store.save([...teams.values()], games, now);
        const cancelled = mayCancel && games.length > 0 ? await store.cancelMissing(games[0].season, pages.flatMap((p) => p.seenIds)) : 0;
        const season = await store.currentSeason();
        const scored = season === null ? 0 : await store.scoreFinished(season, now);
        console.log(`[nhl] ${pages.length} pages, ${games.length} games, cancelled ${cancelled}, scored ${scored} predictions`);
    };

    const stored = await store.currentSeason();
    const oldest = stored === null ? null : await store.oldestSync(stored);
    // Not on the first run: games saved now would look like a season that is already loaded.
    if (oldest) await apply(await loadAround(get, today), false);
    if (!oldest || now.getTime() - oldest.getTime() > DAY_MS) {
        const pages = await loadSeason(get, today);
        await apply(pages, isWholeSeason(pages));
    }
}
