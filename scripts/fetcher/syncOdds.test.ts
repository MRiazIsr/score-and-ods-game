import { expect, test } from "bun:test";
import axios from "axios";
import { describeError } from "./apiClient";
import { median, pairEvents, type OddsEvent, type PairableMatch } from "./syncOdds";

const KICKOFF = "2026-12-26T15:00:00Z";

function event(home: string, away: string, prices: [number, number, number][] = [[2, 3, 4]], commence_time = KICKOFF): OddsEvent {
    return {
        commence_time,
        home_team: home,
        away_team: away,
        bookmakers: prices.map(([h, d, a]) => ({
            markets: [{ key: "h2h", outcomes: [{ name: away, price: a }, { name: home, price: h }, { name: "Draw", price: d }] }],
        })),
    };
}
const match = (id: number, home: string, away: string, utcDate = KICKOFF): PairableMatch => ({
    id,
    utcDate: new Date(utcDate),
    homeTeam: { name: home },
    awayTeam: { name: away },
});
const pairedIds = (events: OddsEvent[], matches: PairableMatch[]) => [...pairEvents(events, matches).odds.keys()];

test("names with suffixes, accents and foreign spelling are paired", () => {
    const cases: [string, string][] = [
        ["Brighton and Hove Albion", "Brighton & Hove Albion FC"],
        ["Bournemouth", "AFC Bournemouth"],
        ["Atlético Madrid", "Club Atlético de Madrid"],
        ["Bayern Munich", "FC Bayern München"],
        ["Inter Milan", "FC Internazionale Milano"],
        ["Bodø/Glimt", "FK Bodø/Glimt"],
        ["Fenerbahce", "Fenerbahçe SK"],
        ["Sporting Lisbon", "Sporting Clube de Portugal"],
        ["Slavia Prague", "SK Slavia Praha"],
        ["AEK Athens", "PAE AEK"],
        ["RC Lens", "Racing Club de Lens"],
        ["PSV Eindhoven", "PSV"],
        ["Paris Saint Germain", "Paris Saint-Germain FC"],
    ];
    for (const [theirs, ours] of cases) {
        expect([theirs, pairedIds([event(theirs, "Arsenal")], [match(1, ours, "Arsenal FC")])]).toEqual([theirs, [1]]);
    }
});

test("teams that only share a word are not paired", () => {
    expect(pairedIds([event("Manchester City", "Arsenal")], [match(1, "Manchester United FC", "Arsenal FC")])).toEqual([]);
    expect(pairedIds([event("Real Madrid", "Arsenal")], [match(1, "Club Atlético de Madrid", "Arsenal FC")])).toEqual([]);
});

test("swapped sides or another date are not paired", () => {
    const events = [event("Arsenal", "Chelsea")];
    expect(pairedIds(events, [match(1, "Chelsea FC", "Arsenal FC")])).toEqual([]);
    expect(pairedIds(events, [match(1, "Arsenal FC", "Chelsea FC", "2027-02-01T15:00:00Z")])).toEqual([]);
});

test("the median price of the bookmakers is used, by outcome name", () => {
    const { odds } = pairEvents(
        [event("Arsenal", "Chelsea", [[1.8, 3.5, 4.2], [1.9, 3.6, 4.4], [9, 3.7, 4.3]])],
        [match(1, "Arsenal FC", "Chelsea FC")],
    );
    expect(odds.get(1)).toEqual({ home: 1.9, draw: 3.6, away: 4.3, goals: null });
    expect(median([2, 3])).toBe(2.5);
});

test("goals use only the 2.5 line, and need both sides", () => {
    const goals = (...lines: [string, number, number][]) => {
        const e = event("Arsenal", "Chelsea");
        for (const [name, point, price] of lines) {
            e.bookmakers.push({ markets: [{ key: "totals", outcomes: [{ name, point, price }] }] });
        }
        return pairEvents([e], [match(1, "Arsenal FC", "Chelsea FC")]).odds.get(1)!.goals;
    };
    expect(goals(["Over", 2.5, 1.8], ["Over", 2.5, 1.9], ["Over", 3.5, 3], ["Under", 2.5, 2], ["Under", 3.5, 1.3])).toEqual({ over: 1.85, under: 2 });
    expect(goals(["Over", 2.5, 1.8], ["Under", 3.5, 1.3])).toBeNull();
});

test("an event without a full set of odds is reported, not saved", () => {
    const e = event("Arsenal", "Chelsea", []);
    const result = pairEvents([e], [match(1, "Arsenal FC", "Chelsea FC")]);
    expect(result.odds.size).toBe(0);
    expect(result.unpaired).toEqual([e]);
});

test("a failed odds request is logged without the key", async () => {
    const server = Bun.serve({ port: 0, fetch: () => Response.json({ message: "nope" }, { status: 401 }) });
    try {
        const err = await axios
            .get(`http://localhost:${server.port}/odds`, { params: { apiKey: "SECRET" } })
            .catch((e: unknown) => e);
        const logged = Bun.inspect(describeError(err));
        expect(logged).toContain("401");
        expect(logged).not.toContain("SECRET");
    } finally {
        server.stop(true);
    }
});
