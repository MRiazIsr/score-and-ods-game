import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";
import type { TableLeague } from "@/app/server/modules/leagues/table";
import { standardRules } from "@/app/server/modules/scoring";
import type { MatchPart } from "@/app/server/modules/matches";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("channelTableRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { channelTableRepository: tables } = await import("./channelTableRepository");
    const { leagueTables } = await import("@/app/server/modules/leagues/table");
    const { privateLeagueRepository: site } = await import("./privateLeagueRepository");

    const NOW = new Date("2026-12-24T12:00:00Z");
    const SEASON = 20262027;
    const DAY = "2026-12-24";
    const season = { season: String(SEASON) };
    const LEAGUE: TableLeague = { tournaments: ["NHL"], channel: true, chosenFrom: null, rules: standardRules };
    const rowsOf = (leagueId: string, part: MatchPart, postedOn?: string) => leagueTables.table(leagueId, LEAGUE, [{ tournament: "NHL", ...part }], { postedOn });

    let owner: string, league: string;
    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany(); // first: bet slips of other suites hold matches
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addUser = async (username: string, data: { isBanned?: boolean; isDeleted?: boolean } = {}) =>
        (await db.user.create({ data: { username, ...data } })).id;
    const addLeague = async (code: string) =>
        (await addChannelLeague(db, { ownerId: owner, code, name: code, mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" })).id;
    // One second apart: joins within one millisecond would be ordered by the random user id.
    let joins = 0;
    const addPlayer = async (name: string, data: { isBanned?: boolean; isDeleted?: boolean } = {}, leagueId = league) => {
        const userId = await addUser(name, data);
        await tables.join(leagueId, userId, name);
        const joinedAt = new Date(NOW.getTime() + ++joins * 1000);
        await db.channelLeaguePlayer.update({ where: { leagueId_userId: { leagueId, userId } }, data: { joinedAt } });
        return userId;
    };
    const addGame = (id: number, of = SEASON, week = 13, gameDate = NOW) =>
        db.nhlGame.create({
            data: { id, season: of, gameType: 2, week, gameDate, startsAt: NOW, status: "FINISHED", homeTeamId: 1, awayTeamId: 2, syncedAt: NOW },
        });
    const post = (gameId: number, day: string | null = DAY, leagueId = league) =>
        db.channelLeagueGame.create({ data: { leagueId, tournament: "NHL", gameId, day: day ? new Date(day) : null } });
    const predict = (userId: string, gameId: number, pointsAwarded: number | null, pointsRule: string | null = null) =>
        db.nhlPrediction.create({ data: { userId, gameId, homeScore: 1, awayScore: 0, pointsAwarded, pointsRule } });
    const table = async (part: MatchPart = season, leagueId = league, postedOn?: string) =>
        (await rowsOf(leagueId, part, postedOn)).map((r) => [r.place, r.name, r.points, r.exact]);

    beforeEach(async () => {
        await wipe();
        owner = await addUser("owner");
        league = await addLeague("first");
        await db.nhlTeam.createMany({
            data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: `T${id}`, logoUrl: "x.svg" })),
        });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("joining again refreshes the name only", async () => {
        const ann = await addPlayer("Ann");
        const before = await db.channelLeaguePlayer.findFirstOrThrow();
        expect(await tables.setHidden(league, owner, ann, true)).toBe(true);
        await tables.join(league, ann, "Anna");
        expect(await db.channelLeaguePlayer.findMany()).toEqual([{ ...before, name: "Anna", hidden: true }]);
        expect(await tables.isPlayer(league, ann)).toBe(true);
        expect(await tables.isPlayer(league, owner)).toBe(false);
    });

    test("only the owner hides", async () => {
        const ann = await addPlayer("Ann");
        const bob = await addPlayer("Bob");
        expect(await tables.setHidden(league, ann, bob, true)).toBe(false);
        expect(await tables.setHidden(league, owner, owner, true)).toBe(false);
        expect(await tables.setHidden(league, owner, bob, true)).toBe(true);
        expect((await table()).map((r) => r[1])).toEqual(["Ann"]);
    });

    test("for the admin: the hidden ones and the top of the season, then the newest of the others", async () => {
        await addGame(1);
        await addGame(2, 20252026);
        await post(1);
        await post(2);
        const ids: Record<string, string> = {};
        // In the order of joining.
        for (const [name, points] of [["a", 0], ["best", 5], ["rude", 9], ["b", 0], ["second", 3], ["c", 0], ["quiet", 0], ["d", 0]] as const) {
            ids[name] = await addPlayer(name);
            if (points) await predict(ids[name], 1, points, "exact");
        }
        await predict(ids.d, 2, 50, "exact"); // last season
        for (const name of ["rude", "quiet"]) await tables.setHidden(league, owner, ids[name], true);
        for (const data of [{ isBanned: true }, { isDeleted: true }]) await addPlayer(`gone${data.isBanned}`, data);

        const lists = async (limit: number) => {
            const { first, newest } = await tables.playersForAdmin(league, LEAGUE, NOW, limit);
            return [first.map((p) => [p.place, p.name, p.points, p.hidden]), newest.map((p) => p.name)];
        };
        const hidden = [[null, "rude", 9, true], [null, "quiet", 0, true]];
        expect(await lists(2)).toEqual([[...hidden, [1, "best", 5, false], [2, "second", 3, false]], ["d", "c"]]);
        expect(await lists(3)).toEqual([[...hidden, [1, "best", 5, false], [2, "second", 3, false], [3, "a", 0, false]], ["d", "c", "b"]]);
        expect((await lists(6))[1]).toEqual([]);

        const { first: [rude], newest: [last] } = await tables.playersForAdmin(league, LEAGUE, NOW, 2);
        expect([rude.userId, last]).toEqual([ids.rude, { userId: ids.d, name: "d", hidden: false, site: false }]);
        // Shown again, the player has the place back.
        await tables.setHidden(league, owner, ids.rude, false);
        expect((await lists(2))[0]).toEqual([hidden[1], [1, "rude", 9, false], [2, "best", 5, false]]);
    });

    test("only posted games of this league count", async () => {
        const ann = await addPlayer("Ann");
        const other = await addLeague("other");
        for (const id of [1, 2, 3]) await addGame(id);
        await post(1);
        await post(2, null);
        await post(3, DAY, other);
        await predict(ann, 1, null);
        await predict(ann, 2, 5, "exact");
        await predict(ann, 3, 5, "exact");
        expect(await table()).toEqual([[1, "Ann", 0, 0]]);
    });

    test("one prediction counts in two leagues of the player", async () => {
        const ann = await addPlayer("Ann");
        const other = await addLeague("other");
        await tables.join(other, ann, "Annie");
        await addGame(1);
        await post(1);
        await post(1, DAY, other);
        await predict(ann, 1, 5, "exact");
        expect(await table()).toEqual([[1, "Ann", 5, 1]]);
        expect(await table(season, other)).toEqual([[1, "Annie", 5, 1]]);
    });

    test("order: points, exact, goal difference, outcome, then who joined first", async () => {
        // Each pair differs in one key only; the joining order is the reverse of the expected one.
        const rules: [string, [number, string][]][] = [
            ["late", [[1, "miss"]]],
            ["early", [[1, "miss"]]],
            ["outcome", [[1, "outcome"]]],
            ["goalDiff", [[1, "goalDiff"]]],
            ["exact", [[1, "exact"]]],
            ["points", [[2, "miss"]]],
        ];
        await addGame(1);
        await post(1);
        for (const [name, [[points, rule]]] of rules) await predict(await addPlayer(name), 1, points, rule);
        await db.channelLeaguePlayer.updateMany({ where: { name: "early" }, data: { joinedAt: new Date("2020-01-01") } });
        expect((await table()).map((r) => r[1])).toEqual(["points", "exact", "goalDiff", "outcome", "early", "late"]);
    });

    test("hidden, banned and deleted players are in no table, and places close up", async () => {
        await addGame(1);
        await post(1);
        const best = await addPlayer("hidden");
        await tables.setHidden(league, owner, best, true);
        const banned = await addPlayer("banned", { isBanned: true });
        const deleted = await addPlayer("deleted", { isDeleted: true });
        for (const id of [best, banned, deleted]) await predict(id, 1, 5, "exact");
        await addPlayer("Ann");
        await addPlayer("Bob");
        expect(await table()).toEqual([[1, "Ann", 0, 0], [2, "Bob", 0, 0]]);
        expect(await tables.playerCount(league, { tournaments: ["NHL"], channel: true })).toBe(2);
    });

    test("day, week and season", async () => {
        const ann = await addPlayer("Ann");
        await addGame(1);
        await addGame(2, SEASON, 12, new Date("2026-12-17"));
        await addGame(3, 20252026, 12, new Date("2025-12-24"));
        await post(1);
        await post(2, "2026-12-17");
        await post(3, "2025-12-24");
        for (const [gameId, points] of [[1, 5], [2, 3], [3, 7]]) await predict(ann, gameId, points, "exact");
        expect(await table({ all: true }, league, DAY)).toEqual([[1, "Ann", 5, 1]]);
        expect(await table({ from: "2026-12-14", to: "2026-12-20" })).toEqual([[1, "Ann", 3, 1]]);
        expect(await table(season)).toEqual([[1, "Ann", 8, 2]]);
    });

    test("a player without finished games is listed with 0", async () => {
        const ann = await addPlayer("Ann");
        await addPlayer("Bob");
        await addGame(1);
        await post(1);
        await predict(ann, 1, null);
        expect(await table()).toEqual([[1, "Ann", 0, 0], [2, "Bob", 0, 0]]);
    });

    test("posts: newest day first, results before games, predictions of the league's players", async () => {
        const ann = await addPlayer("Ann");
        const bob = await addPlayer("Bob");
        await tables.setHidden(league, owner, bob, true);
        const stranger = await addUser("stranger");
        await addGame(1);
        await addGame(2);
        await post(1);
        await post(2, null);
        for (const userId of [ann, bob, stranger]) await predict(userId, 1, null);
        await predict(ann, 2, null);
        await db.channelPost.createMany({
            data: [
                { leagueId: league, kind: "GAMES", day: new Date("2026-12-23"), sentAt: NOW },
                { leagueId: league, kind: "GAMES", day: new Date(DAY) },
                { leagueId: league, kind: "RESULTS", day: new Date(DAY), sentAt: NOW },
            ],
        });
        expect(await tables.posts(league, ["NHL"], 10)).toEqual([
            { kind: "RESULTS", day: DAY, sentAt: NOW, predictions: 2 },
            { kind: "GAMES", day: DAY, sentAt: null, predictions: 2 },
            { kind: "GAMES", day: "2026-12-23", sentAt: NOW, predictions: 0 },
        ]);
        expect(await tables.posts(league, ["NHL"], 1)).toHaveLength(1);
    });

    test("posts: both parts of a day, the later one first, with the predictions of the whole day", async () => {
        const ann = await addPlayer("Ann");
        for (const id of [1, 2]) {
            await addGame(id);
            await post(id);
            await predict(ann, id, null);
        }
        const day = new Date(DAY);
        await db.channelPost.createMany({
            data: [
                { leagueId: league, kind: "GAMES", day, sentAt: NOW },
                { leagueId: league, kind: "GAMES", day, part: 1 },
                { leagueId: league, kind: "GAMES", day, part: 2, sentAt: NOW },
            ],
        });
        expect((await tables.posts(league, ["NHL"], 10)).map((p) => [p.kind, p.day, p.sentAt, p.predictions])).toEqual([
            ["GAMES", DAY, NOW, 2], ["GAMES", DAY, null, 2], ["GAMES", DAY, NOW, 2],
        ]);
        // Without the first part the order shows.
        await db.channelPost.deleteMany({ where: { part: 0 } });
        expect((await tables.posts(league, ["NHL"], 10)).map((p) => p.sentAt)).toEqual([NOW, null]);
    });

    describe("members of the site", () => {
        const addMember = async (username: string, tag?: string) => {
            const userId = (await db.user.create({ data: { username, tag } })).id;
            await db.privateLeagueMember.create({ data: { leagueId: league, userId, joinedAt: new Date(NOW.getTime() + ++joins * 1000) } });
            return userId;
        };

        test("stand in the same table once they predicted a posted game", async () => {
            for (const id of [1, 2]) await addGame(id);
            await post(1);
            await post(2, null); // ticked, not posted
            const ann = await addPlayer("@ann");
            const [bob, lazy] = [await addMember("bob"), await addMember("lazy")];
            await predict(ann, 1, 1, "outcome");
            await predict(bob, 1, 3, "exact");
            await predict(bob, 2, 3, "exact");
            await predict(lazy, 2, 3, "exact");
            for (const [part, day] of [[season], [{ all: true }], [{ all: true }, DAY]] as [MatchPart, string?][]) expect(await table(part, league, day)).toEqual([[1, "bob", 3, 1], [2, "@ann", 1, 0]]);
            expect(await tables.playerCount(league, { tournaments: ["NHL"], channel: true })).toBe(2);
            expect((await tables.posts(league, ["NHL"], 5)).length).toBe(0);
            const { first } = await tables.playersForAdmin(league, LEAGUE, NOW, 5);
            expect(first.map((p) => [p.name, p.site])).toEqual([["bob", true], ["@ann", false]]);
            expect((await tables.playersForAdmin(league, LEAGUE, NOW, 0)).newest).toEqual([]);
        });

        test("have no name that Telegram would take for a mention", async () => {
            await addGame(1);
            await post(1);
            for (const [name, tag] of [["one", "@ivan"], ["two", " @@ivan "], ["three", "@"], ["four", ""], ["five", "Big Bob"]]) await predict(await addMember(name, tag), 1, 0);
            const names = (await table()).map((r) => String(r[1]).trim());
            expect(names).toEqual(["ivan", "ivan", "three", "four", "Big Bob"]);
        });

        test("who also play in Telegram with the same account are there once", async () => {
            await addGame(1);
            await post(1);
            const ann = await addPlayer("@ann");
            await db.privateLeagueMember.create({ data: { leagueId: league, userId: ann } });
            await predict(ann, 1, 3, "exact");
            expect(await table()).toEqual([[1, "@ann", 3, 1]]);
        });
    });

    describe("bans", () => {
        test("a Telegram player is out, is not taken back by a save, and comes back after the ban is lifted", async () => {
            const ann = await addPlayer("@ann");
            expect(await site.ban(league, ann, owner)).toBe(false);
            expect(await site.ban(league, owner, ann)).toBe(true);
            expect(await site.bans(league, owner)).toEqual([{ userId: ann, name: "@ann" }]);
            await tables.join(league, ann, "@ann");
            expect(await tables.isPlayer(league, ann)).toBe(false);
            const other = await addLeague("other");
            await tables.join(other, ann, "@ann");
            expect(await tables.isPlayer(other, ann)).toBe(true);
            await site.unban(league, owner, ann);
            await tables.join(league, ann, "@ann");
            expect(await tables.isPlayer(league, ann)).toBe(true);
        });

        test("a save at the same moment does not bring the player back", async () => {
            const ann = await addPlayer("@ann");
            await Promise.all([tables.join(league, ann, "@ann"), site.ban(league, owner, ann), tables.join(league, ann, "@ann")]);
            expect(await tables.isPlayer(league, ann)).toBe(false);
        });
    });

    test("5000 players with 20 games each take less than a second", async () => {
        for (let id = 1; id <= 20; id++) {
            await addGame(id);
            await post(id);
        }
        await db.$executeRaw`INSERT INTO users (id, username, updated_at)
            SELECT gen_random_uuid(), 'p' || i, now() FROM generate_series(1, 5000) i`;
        await db.$executeRaw`INSERT INTO channel_league_players (league_id, user_id, name)
            SELECT ${league}::uuid, id, username FROM users WHERE id <> ${owner}::uuid`;
        await db.$executeRaw`INSERT INTO nhl_predictions (id, user_id, game_id, home_score, away_score, points_awarded, points_rule, updated_at)
            SELECT gen_random_uuid(), p.user_id, g.id, 1, 0, 1, 'outcome', now() FROM channel_league_players p CROSS JOIN nhl_games g`;
        await db.$executeRaw`ANALYZE users, channel_league_players, channel_league_games, nhl_predictions, nhl_games`;
        const start = performance.now();
        const rows = await rowsOf(league, season);
        const ms = performance.now() - start;
        console.log(`table of 5000 players: ${Math.round(ms)} ms`);
        expect(rows).toHaveLength(5000);
        expect(rows[0]).toMatchObject({ place: 1, points: 20 });
        expect(ms).toBeLessThan(1000);
    }, 30_000);
});
