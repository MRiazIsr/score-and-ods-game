import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("widget routes", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const league = await import("./route");
    const picks = await import("./picks/route");
    const table = await import("./table/route");
    const prizes = await import("./prizes/route");
    const email = await import("./email/route");
    const { privateLeagueRepository: leagues } = await import("@/app/server/db/repositories/privateLeagueRepository");
    const { forgetTables } = await import("@/app/server/services/tableCache");

    const PL = 2021;
    const NHL_GAME = 2_026_020_001;
    const key = (n: number) => String(n).padStart(43, "k");
    let owner: string, id: string, visits = 0;
    /** Each test has an address of its own, because the limits outlive it. */
    const call = (route: (r: Request, p: { params: Promise<{ lang: string; id: string }> }) => Promise<Response>, k: string | null, body?: object, { lang = "ru", of = id, query = "" } = {}) =>
        route(new Request(`http://localhost/api/widget${query}`, {
            method: body ? "PUT" : "GET",
            body: body && JSON.stringify(body),
            headers: { "cf-connecting-ip": `10.0.0.${visits}`, ...(k && { authorization: `Widget ${k}` }) },
        }), { params: Promise.resolve({ lang, id: of }) });
    const answer = async (response: Promise<Response>) => {
        const got = await response;
        const text = await got.text();
        expect(got.headers.get("cache-control")).toBe("no-store");
        expect(text).not.toContain("example.com");
        for (const { id: userId } of await db.user.findMany({ select: { id: true } })) expect(text).not.toContain(userId);
        return [got.status, JSON.parse(text)];
    };
    const mark = { name: " Mark ", tag: "@Mark77", email: "Mark@Example.com" };
    const both = [{ gameId: NHL_GAME, home: 3, away: 2 }, { gameId: -1, home: 1, away: 0 }];
    const saved = both.map(({ gameId }) => ({ gameId, result: "saved" }));

    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    beforeEach(async () => {
        await wipe();
        visits++;
        const soon = new Date(Date.now() + 24 * 3_600_000);
        owner = (await db.user.create({ data: { username: "owner", usernameChosenAt: new Date() } })).id;
        for (const [competition, code] of [[PL, "PL"], [2001, "CL"]] as const) await db.competition.create({ data: { id: competition, code, name: code, type: "LEAGUE" } });
        const seasons = await Promise.all([PL, 2001].map((competitionId) => db.season.create({ data: { competitionId, year: 2026 } })));
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        await db.match.createMany({ data: seasons.map((s, i) => ({ id: i + 1, competitionId: s.competitionId, seasonId: s.id, homeTeamId: 1, awayTeamId: 2, utcDate: soon, status: "TIMED" as const })) });
        await db.nhlTeam.createMany({ data: [[1, "BOS"], [2, "NYR"]].map(([team, abbrev]) => ({ id: Number(team), name: "T", shortName: `In English ${abbrev}`, abbrev: String(abbrev), logoUrl: "t.svg" })) });
        await db.nhlGame.create({
            data: { id: NHL_GAME, season: 20262027, week: 13, gameType: 2, gameDate: soon, startsAt: soon, status: "TIMED", homeTeamId: 1, awayTeamId: 2, syncedAt: soon },
        });
        id = (await leagues.create(owner, "Friday", ["PL", "NHL"]))!.id;
        await leagues.setWidgetSites(id, owner, ["a.com"]);
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("404: the widget is off, there is no such league or language", async () => {
        const off = (await leagues.create(owner, "Off", ["NHL"]))!.id;
        for (const other of [{ of: off }, { of: "x" }, { of: crypto.randomUUID() }, { lang: "de" }]) {
            expect(await answer(call(league.GET, null, undefined, other))).toEqual([404, { error: "notFound" }]);
        }
    });

    test("everybody reads the league, its table and its prizes", async () => {
        const [status, body] = await answer(call(league.GET, null));
        expect([status, body.channel, body.joined, body.email, body.prizes]).toEqual([200, { title: "Friday", username: null }, false, false, false]);
        expect(body.games.map((g: { id: number; tournament: string; home: { name: string } }) => [g.id, g.tournament, g.home.name]).sort()).toEqual([[-1, "Premier League", "A"], [NHL_GAME, "NHL", "Бостон"]].sort());
        const [, english] = await answer(call(league.GET, null, undefined, { lang: "en" }));
        expect(JSON.stringify(english)).toContain("In English BOS");
        expect((await answer(call(table.GET, null)))[1].rows.map((r: { name: string }) => r.name)).toEqual(["@owner"]);
        expect((await answer(call(prizes.GET, null)))[1].periods).toEqual([]);
    });

    test("the first save makes the player, and again it changes nothing", async () => {
        for (let i = 0; i < 2; i++) expect(await answer(call(picks.PUT, key(1), { picks: both, player: mark }))).toEqual([200, { results: saved }]);
        const players = await db.user.findMany({ where: { widgetLeagueId: id }, include: { predictions: true, nhlPredictions: true } });
        expect(players.map((p) => [p.username, p.widgetName, p.widgetEmail, p.email, p.predictions.length, p.nhlPredictions.length])).toEqual([["mark77", "Mark", "mark@example.com", null, 1, 1]]);
        const [, body] = await answer(call(league.GET, key(1)));
        expect([body.joined, body.email, body.games.map((g: { pick: object }) => g.pick)]).toEqual([true, true, expect.arrayContaining([{ home: 3, away: 2 }, { home: 1, away: 0 }])]);
        forgetTables(id);
        expect((await answer(call(table.GET, key(1))))[1].rows).toContainEqual({ place: "2", name: "Mark @mark77", points: 0, exact: 0, mine: true });
    });

    test("the widget tells the rules of its league, and counts a match by them", async () => {
        await call(picks.PUT, key(1), { picks: both, player: mark });
        await db.nhlGame.updateMany({ data: { status: "FINISHED", startsAt: new Date(Date.now() - 3_600_000), homeScore: 3, awayScore: 2, homeScoreReg: 3, awayScoreReg: 2, lastPeriod: "REG" } });
        const read = async () => {
            forgetTables(id);
            const [, body] = await answer(call(league.GET, key(1)));
            return [body.rules.exact, body.games.find((g: { id: number }) => g.id === NHL_GAME).points];
        };
        const before = await read();
        expect(before[0]).toBe(3);
        await leagues.setRules(id, owner, { exact: 30, goalDiff: 20, outcome: 10 });
        expect(await read()).toEqual([30, before[1] * 10]);
        expect(before[1]).toBeGreaterThan(0);
    });

    test("a taken tag saves nothing, and a visitor must say who it is", async () => {
        expect(await answer(call(picks.PUT, key(1), { picks: both, player: { ...mark, tag: "owner" } }))).toEqual([409, { error: "taken" }]);
        for (const player of [undefined, { ...mark, name: " " }, { ...mark, tag: "тег" }, { ...mark, email: "x" }]) {
            expect(await answer(call(picks.PUT, key(1), { picks: both, player }))).toEqual([400, { error: "invalid" }]);
        }
        expect(await answer(call(picks.PUT, null, { picks: both, player: mark }))).toEqual([400, { error: "invalid" }]);
        expect(await db.user.count()).toBe(1);
        expect(await db.nhlPrediction.count()).toBe(0);
    });

    test("nothing open: no player. A match of another tournament is not in the league", async () => {
        await db.nhlGame.updateMany({ data: { startsAt: new Date(0) } });
        const asked = [{ gameId: NHL_GAME, home: 1, away: 0 }, { gameId: -2, home: 1, away: 0 }, { gameId: 5, home: 1, away: 0 }];
        expect(await answer(call(picks.PUT, key(1), { picks: asked, player: mark }))).toEqual([200, { results: [{ gameId: NHL_GAME, result: "closed" }, { gameId: -2, result: "unknown" }, { gameId: 5, result: "unknown" }] }]);
        expect(await db.user.count()).toBe(1);
    });

    test("the league of a channel has only the posted games", async () => {
        id = (await addChannelLeague(db, { ownerId: owner, code: "abcdefghij", name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" })).id;
        await leagues.setWidgetSites(id, owner, ["a.com"]);
        const one = [{ gameId: NHL_GAME, home: 1, away: 0 }];
        expect(await answer(call(picks.PUT, key(2), { picks: one, player: mark }))).toEqual([200, { results: [{ gameId: NHL_GAME, result: "unknown" }] }]);
        await db.channelLeagueGame.create({ data: { leagueId: id, tournament: "NHL", gameId: NHL_GAME, day: new Date() } });
        expect((await answer(call(league.GET, null)))[1].games).toHaveLength(1);
        expect(await answer(call(picks.PUT, key(2), { picks: one, player: mark }))).toEqual([200, { results: [{ gameId: NHL_GAME, result: "saved" }] }]);
        // Telegram is switched off: the league has all its games again.
        await db.channelLeagueGame.deleteMany();
        forgetTables(id);
        expect((await answer(call(league.GET, null)))[1].games).toEqual([]);
        await db.channelLeague.update({ where: { id }, data: { isOn: false } });
        forgetTables(id);
        expect((await answer(call(league.GET, null)))[1].games).toHaveLength(1);
    });

    test("where the owner chooses the games, the widget has only those", async () => {
        await leagues.setGameMode(id, owner, "SELECTED", new Date());
        await leagues.selectGames(id, owner, [-1], new Date());
        forgetTables(id);
        expect((await answer(call(league.GET, null)))[1].games.map((g: { id: number }) => g.id)).toEqual([-1]);
        expect(await answer(call(picks.PUT, key(3), { picks: both, player: mark }))).toEqual([200, { results: [{ gameId: NHL_GAME, result: "unknown" }, { gameId: -1, result: "saved" }] }]);
    });

    test("a banned player is out", async () => {
        await call(picks.PUT, key(1), { picks: both, player: mark });
        const { id: player } = await db.user.findUniqueOrThrow({ where: { username: "mark77" } });
        await leagues.ban(id, owner, player);
        expect(await answer(call(league.GET, key(1)))).toEqual([403, { error: "blocked" }]);
        expect(await answer(call(picks.PUT, key(1), { picks: both }))).toEqual([403, { error: "blocked" }]);
    });

    test("the email comes later or changes, for a player only", async () => {
        await call(picks.PUT, key(1), { picks: both, player: { ...mark, email: undefined } });
        expect((await answer(call(league.GET, key(1))))[1].email).toBe(false);
        expect(await answer(call(email.PUT, key(1), { email: "new@example.com" }))).toEqual([200, {}]);
        expect((await answer(call(league.GET, key(1))))[1].email).toBe(true);
        expect((await answer(call(email.PUT, key(1), { email: "new" })))[0]).toBe(400);
        expect((await answer(call(email.PUT, key(9), { email: "new@example.com" })))[0]).toBe(400);
    });

    test("60 new players an hour from one address", async () => {
        const one = [{ gameId: -1, home: 1, away: 0 }];
        const statuses = [];
        for (let i = 0; i < 61; i++) statuses.push((await call(picks.PUT, key(100 + i), { picks: one, player: { name: "Mark", tag: `mark${i}` } })).status);
        expect(statuses.filter((s) => s === 200)).toHaveLength(60);
        expect(statuses.at(-1)).toBe(429);
    });
});
