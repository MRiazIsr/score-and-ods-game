import axios from "axios";
import { prisma } from "@/app/server/db/client";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";

const SPORT_KEYS: Record<number, string> = {
    [CompetitionsEntity.competitionsIds.ENGLISH_PREMIER_LEAGUE_ID]: "soccer_epl",
    [CompetitionsEntity.competitionsIds.CHAMPIONS_LEAGUE_ID]: "soccer_uefa_champs_league",
};

const HOUR = 3_600_000;
/** Every 8th hourly run: two competitions x two markets stay under the free 500 credits a month.
 *  Half an hour short of 8 because the timer drifts. */
const REFRESH_AFTER_MS = 7.5 * HOUR;
/** The only goal line in the game: bookmakers list others too, but this one for every match. */
const GOAL_LINE = 2.5;
const KICKOFF_TOLERANCE_MS = 24 * HOUR;

export interface OddsEvent {
    commence_time: string;
    home_team: string;
    away_team: string;
    bookmakers: { markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[];
}

export interface PairableMatch {
    id: number;
    utcDate: Date;
    homeTeam: { name: string };
    awayTeam: { name: string };
}

export interface MatchOdds {
    home: number;
    draw: number;
    away: number;
    /** Goals over / under 2.5, null when no bookmaker prices both. */
    goals: { over: number; under: number } | null;
}

/** Words that differ between the two sources: The Odds API spelling -> football-data.org spelling. */
const ALIASES: Record<string, string> = {
    munich: "munchen",
    inter: "internazionale",
    milan: "milano",
    prague: "praha",
    lisbon: "portugal",
};
const NOISE = new Set(["fc", "afc", "cf", "sc", "sk", "fk", "ac", "as", "rc", "kv", "club", "clube", "racing", "de", "and", "pae"]);

function nameWords(name: string): Set<string> {
    const words = name
        .toLowerCase()
        .replaceAll("ø", "o")
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .split(/[^a-z0-9]+/)
        .filter((w) => w && !NOISE.has(w))
        .map((w) => ALIASES[w] ?? w);
    return new Set(words);
}

function sameTeam(a: string, b: string): boolean {
    const [x, y] = [nameWords(a), nameWords(b)];
    const [small, big] = x.size <= y.size ? [x, y] : [y, x];
    return small.size > 0 && [...small].every((w) => big.has(w));
}

export function median(prices: number[]): number {
    const sorted = [...prices].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function eventOdds(event: OddsEvent): MatchOdds | null {
    const markets = event.bookmakers.flatMap((b) => b.markets);
    const price = (market: string, name: string, point?: number) => {
        const prices = markets
            .filter((m) => m.key === market)
            .flatMap((m) => m.outcomes)
            .filter((o) => o.name === name && o.point === point && o.price > 1)
            .map((o) => o.price);
        return prices.length > 0 ? median(prices) : null;
    };
    const [home, draw, away] = [price("h2h", event.home_team), price("h2h", "Draw"), price("h2h", event.away_team)];
    if (!home || !draw || !away) return null;
    const [over, under] = [price("totals", "Over", GOAL_LINE), price("totals", "Under", GOAL_LINE)];
    return { home, draw, away, goals: over && under ? { over, under } : null };
}

/** The two sources share no ids: a pair needs both names, the same sides, a close kickoff and no rival. */
export function pairEvents(
    events: OddsEvent[],
    matches: PairableMatch[],
): { odds: Map<number, MatchOdds>; unpaired: OddsEvent[] } {
    const odds = new Map<number, MatchOdds>();
    const unpaired: OddsEvent[] = [];
    for (const event of events) {
        const kickoff = new Date(event.commence_time).getTime();
        const candidates = matches.filter(
            (m) =>
                Math.abs(m.utcDate.getTime() - kickoff) <= KICKOFF_TOLERANCE_MS &&
                sameTeam(event.home_team, m.homeTeam.name) &&
                sameTeam(event.away_team, m.awayTeam.name),
        );
        const prices = eventOdds(event);
        if (candidates.length === 1 && prices) odds.set(candidates[0].id, prices);
        else unpaired.push(event);
    }
    return { odds, unpaired };
}

export async function syncOdds(competitionId: number, now: Date = new Date()): Promise<void> {
    const apiKey = process.env.ODDS_API_KEY;
    const sport = SPORT_KEYS[competitionId];
    if (!apiKey || !sport) {
        console.log(`[syncOdds ${competitionId}] skipped: ${apiKey ? "unknown competition" : "ODDS_API_KEY not set"}`);
        return;
    }

    const competition = await prisma.competition.findUniqueOrThrow({ where: { id: competitionId } });
    if (competition.oddsSyncedAt && now.getTime() - competition.oddsSyncedAt.getTime() < REFRESH_AFTER_MS) return;

    // The key goes in `params`, so it stays out of the URL that describeError logs.
    const { data, headers } = await axios.get<OddsEvent[]>(`https://api.the-odds-api.com/v4/sports/${sport}/odds`, {
        params: { apiKey, regions: "eu", markets: "h2h,totals", oddsFormat: "decimal" },
        timeout: 30_000,
    });

    const matches = await prisma.match.findMany({
        where: { competitionId, utcDate: { gt: now } },
        select: { id: true, utcDate: true, homeTeam: { select: { name: true } }, awayTeam: { select: { name: true } } },
    });
    const upcoming = data.filter((e) => new Date(e.commence_time) > now);
    const { odds, unpaired } = pairEvents(upcoming, matches);

    await prisma.$transaction([
        prisma.match.updateMany({
            where: { competitionId, utcDate: { gt: now }, id: { notIn: [...odds.keys()] } },
            data: { oddsHome: null, oddsDraw: null, oddsAway: null, oddsOver25: null, oddsUnder25: null },
        }),
        ...[...odds].map(([id, o]) =>
            prisma.match.update({
                where: { id },
                data: {
                    oddsHome: o.home.toFixed(2),
                    oddsDraw: o.draw.toFixed(2),
                    oddsAway: o.away.toFixed(2),
                    oddsOver25: o.goals?.over.toFixed(2) ?? null,
                    oddsUnder25: o.goals?.under.toFixed(2) ?? null,
                },
            }),
        ),
        prisma.competition.update({ where: { id: competitionId }, data: { oddsSyncedAt: now } }),
    ]);

    console.log(
        `[syncOdds ${competitionId}] ${odds.size} matches with odds, ${headers["x-requests-remaining"]} credits left`,
    );
    for (const e of unpaired) {
        console.warn(`[syncOdds ${competitionId}] no match or odds for "${e.home_team}" - "${e.away_team}" ${e.commence_time}`);
    }
}
