import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { standardRules } from "@/app/server/modules/scoring";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("widget players", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { userRepository: users } = await import("./userRepository");
    const { privateLeagueRepository: leagues } = await import("./privateLeagueRepository");
    const { channelTableRepository: tables } = await import("./channelTableRepository");
    const { leagueTables } = await import("@/app/server/modules/leagues/table");
    const { predictionRepository } = await import("./predictionRepository");
    const { nhlRepository } = await import("./nhlRepository");

    const PL = 2021;
    const NOW = new Date("2026-12-26T12:00:00Z");
    let owner: string, league: string, other: string, channel: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const add = (leagueId: string, username: string, keyHash = `key of ${username}`, email: string | null = null) =>
        users.createWidgetPlayer({ leagueId, keyHash, username, name: "Mark", email });
    const added = async (...of: Parameters<typeof add>) => {
        const player = await add(...of);
        if (player === "taken") throw new Error("taken");
        return player;
    };
    const names = async (leagueId: string) => (await leagueTables.table(leagueId, { tournaments: ["NHL"], channel: true, chosenFrom: null, rules: standardRules }, [{ tournament: "NHL", all: true }])).map((r) => r.name);

    beforeEach(async () => {
        await wipe();
        owner = (await db.user.create({ data: { username: "owner", usernameChosenAt: NOW } })).id;
        await db.competition.create({ data: { id: PL, code: "PL", name: "PL", type: "LEAGUE" } });
        league = (await leagues.create(owner, "Friday", ["PL", "NHL"]))!.id;
        other = (await leagues.create(owner, "Sunday", ["PL"]))!.id;
        channel = (await addChannelLeague(db, { ownerId: owner, code: "abcdefghij", name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" })).id;

        const season = await db.season.create({ data: { competitionId: PL, year: 2026 } });
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        await db.match.create({
            data: { id: 1, competitionId: PL, seasonId: season.id, homeTeamId: 1, awayTeamId: 2, utcDate: NOW, status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1 },
        });
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: "T", logoUrl: "t.svg" })) });
        await db.nhlGame.create({
            data: { id: 1, season: 20262027, week: 13, gameType: 2, gameDate: NOW, startsAt: NOW, status: "FINISHED", homeTeamId: 1, awayTeamId: 2, homeScoreReg: 3, awayScoreReg: 2, syncedAt: NOW },
        });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("one key is one player, also when the first save comes twice at once", async () => {
        const [a, b] = await Promise.all([added(league, "mark77", "k"), added(league, "mark77", "k")]);
        expect(a.id).toBe(b.id);
        expect((await added(league, "another", "k")).username).toBe("mark77");
        expect((await users.findByWidgetKey(league, "k"))?.id).toBe(a.id);
        expect(await users.findByWidgetKey(other, "k")).toBeNull();
        expect(await users.findByWidgetKey(league, "K")).toBeNull();
    });

    test("a tag is unique on the whole site", async () => {
        await added(league, "mark77");
        expect(await add(league, "mark77", "second")).toBe("taken");
        expect(await add(other, "mark77", "third")).toBe("taken");
        expect(await add(league, "owner", "fourth")).toBe("taken");
    });

    test("they go with their league, and nobody else does", async () => {
        const gone = await added(league, "gone");
        const stays = await added(other, "stays");
        await predictionRepository.upsert(gone.id, 1, 2, 1);
        await leagues.delete(league, owner);
        expect((await db.user.findMany({ orderBy: { username: "asc" } })).map((u) => u.id)).toEqual([owner, stays.id]);
        expect(await db.userPrediction.count()).toBe(0);
    });

    test("in the table of a channel league until banned, and again after the ban is lifted", async () => {
        const { id } = await added(channel, "mark77");
        expect(await names(channel)).toEqual(["Mark @mark77"]);
        expect(await tables.playerCount(channel, { tournaments: ["NHL"], channel: true })).toBe(1);
        expect(await leagues.ban(league, owner, id)).toBe(false); // not a player of that one
        expect(await leagues.ban(channel, owner, id)).toBe(true);
        expect(await leagues.ban(channel, owner, id)).toBe(false);
        expect(await names(channel)).toEqual([]);
        expect(await users.widgetPlayers(channel, 10)).toEqual([]);
        expect(await users.widgetPlayerCount(channel)).toBe(0);
        expect(await leagues.bans(channel, owner)).toEqual([{ userId: id, name: "Mark @mark77" }]);
        await leagues.unban(channel, owner, id);
        expect(await names(channel)).toEqual(["Mark @mark77"]);
        expect(await users.widgetPlayers(channel, 10)).toEqual([{ userId: id, name: "Mark @mark77" }]);
        expect(await users.widgetPlayerCount(channel)).toBe(1);
        expect(await users.widgetPlayerCount(league)).toBe(0);
    });

    test("not in the tables of the whole site", async () => {
        const { id } = await added(league, "mark77", "k", "mark@example.com");
        await predictionRepository.upsert(id, 1, 2, 1);
        await db.nhlPrediction.create({ data: { userId: id, gameId: 1, homeScore: 3, awayScore: 2 } });
        expect((await users.findAllForLeaderboard()).map((u) => u.id)).toEqual([owner]);
        expect((await users.findAllForLeaderboard(undefined, { siteOnly: true })).map((u) => u.id)).toEqual([owner]);
        expect(await predictionRepository.findScoreboardRows(PL, {})).toEqual([]);
        expect(await nhlRepository.scoreboardRows({})).toEqual([]);
        expect(await nhlRepository.visiblePicks(1)).toEqual([]);
        expect(await predictionRepository.findVisibleUsersPredictionsForMatch(1)).toEqual([]);
        expect(await users.findByEmail("mark@example.com")).toBeNull();
    });

    test("the widget is on while there are websites and the owner may play", async () => {
        expect(await leagues.forWidget(league)).toBeNull();
        expect(await leagues.setWidgetSites(league, "00000000-0000-4000-8000-000000000000", ["a.com"])).toBe(false);
        expect(await leagues.setWidgetSites(league, owner, ["a.com", "b.org"])).toBe(true);
        expect(await leagues.widgetSites(league)).toEqual(["a.com", "b.org"]);
        expect(await leagues.forWidget(league)).toEqual({ id: league, name: "Friday", tournaments: ["PL", "NHL"], channel: null, rules: standardRules, chosenFrom: null });
        await leagues.setWidgetSites(channel, owner, ["a.com"]);
        expect((await leagues.forWidget(channel))?.channel?.code).toBe("abcdefghij");
        await db.user.update({ where: { id: owner }, data: { isBanned: true } });
        expect(await leagues.widgetSites(league)).toEqual([]);
        expect(await leagues.forWidget(league)).toBeNull();
    });
});
