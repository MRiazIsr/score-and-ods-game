import { Prisma } from "@prisma/client";
import axios from "axios";
import { z } from "zod";
import { nhlBetRepository } from "@/app/server/db/repositories/nhlBetRepository";
import type { NhlOdds, NhlOddsDay } from "@/app/server/modules/nhl/types";

const PageSchema = z.object({ currentOddsDate: z.iso.date(), lastUpdatedUTC: z.iso.datetime().nullish(), games: z.array(z.unknown()) });
const EntrySchema = z.object({ description: z.string(), value: z.number(), qualifier: z.string() });
/** Entries are read one by one: a strange one in a market we do not use must not cost the game its prices. */
const TeamSchema = z.object({ odds: z.array(z.unknown()).nullish() }).transform(({ odds }) =>
    (odds ?? []).flatMap((entry) => EntrySchema.safeParse(entry).data ?? []),
);
const GameSchema = z.object({ gameId: z.number().int().positive(), homeTeam: TeamSchema, awayTeam: TeamSchema });

type Odds = z.infer<typeof TeamSchema>;

/** American odds to decimal text: +130 is 2.30, -122 is 1.82. Null when the number is not an American price. */
export function decimalOdds(american: number): string | null {
    if (Math.abs(american) < 100) return null;
    const value = new Prisma.Decimal(american);
    return (american > 0 ? value.div(100) : new Prisma.Decimal(100).div(value.abs())).add(1).toFixed(2);
}

/** The order of the entries differs from game to game, so they are found by name. */
function price(odds: Odds, description: string, qualifier: string): string | null {
    const found = odds.find((o) => o.description === description && o.qualifier === qualifier);
    return found ? decimalOdds(found.value) : null;
}

/** "O6.5" on the home team is over, "U6.5" on the away team is under. */
function total(home: Odds, away: Odds): NhlOdds["total"] {
    const side = (odds: Odds, letter: "O" | "U") => {
        const found = odds.find((o) => o.description === "OVER_UNDER" && o.qualifier.startsWith(letter));
        const line = found && /^[OU](\d{1,2}(\.[05])?)$/.exec(found.qualifier)?.[1];
        const value = found && decimalOdds(found.value);
        return line && value ? { line: Number(line).toFixed(1), value } : null;
    };
    const [over, under] = [side(home, "O"), side(away, "U")];
    return over && under && over.line === under.line ? { line: over.line, over: over.value, under: under.value } : null;
}

/** A game without all three 3-way prices is absent. Throws when the answer cannot be read at all. */
export function parseNhlOdds(data: unknown): NhlOddsDay {
    const result = new Map<number, NhlOdds>();
    const { currentOddsDate, lastUpdatedUTC, games } = PageSchema.parse(data);
    let broken = 0;
    for (const item of games) {
        const parsed = GameSchema.safeParse(item);
        if (!parsed.success) {
            broken++;
            console.warn(`[nhl odds] a game skipped: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
            continue;
        }
        const { gameId, homeTeam, awayTeam } = parsed.data;
        const home = price(homeTeam, "MONEY_LINE_3_WAY", "");
        const draw = price(homeTeam, "MONEY_LINE_3_WAY", "Draw");
        const away = price(awayTeam, "MONEY_LINE_3_WAY", "");
        if (home && draw && away) result.set(gameId, { home, draw, away, total: total(homeTeam, awayTeam) });
    }
    if (broken > 0 && broken === games.length) throw new Error("the NHL odds have an unknown format");
    return { date: currentOddsDate, updatedAt: lastUpdatedUTC ? new Date(lastUpdatedUTC) : null, odds: result };
}

export const getNhlOdds = async (): Promise<unknown> =>
    (await axios.get<unknown>("https://api-web.nhle.com/v1/partner-game/US/now", { timeout: 10_000 })).data;

/** The odds of today's games. When the request fails the stored ones stay, and betting closes by itself once they are old. */
export async function syncNhlOdds(
    get: () => Promise<unknown>,
    store: Pick<typeof nhlBetRepository, "saveOdds"> = nhlBetRepository,
    now: Date = new Date(),
): Promise<void> {
    const saved = await store.saveOdds(parseNhlOdds(await get()), now);
    console.log(`[nhl odds] ${saved} games with odds`);
}
