import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("prizes", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const removePicture = mock(async (_key: string) => {});
    mock.module("./pictureStorage", () => ({ removePicture }));
    const { savePrizes, removePrizes, runningPrizes, savePrizeNote, prizeSettings } = await import("./prizes");
    const { prizeRepository } = await import("../db/repositories/prizeRepository");
    const { forgetTables } = await import("./tableCache");

    const NOW = new Date("2026-12-24T12:00:00Z"); // Thursday
    const SEASON = 20262027;
    const rows = (text: string) => ({ rows: [{ from: 1, to: 2, text }], bottom: { place: 1, text: "candy" } });

    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    let owner: string, joins = 0;
    const addUser = async (username: string, data: { isBanned?: boolean; tag?: string } = {}) =>
        (await db.user.create({ data: { username, ...data } })).id;
    const joinedAt = () => new Date(NOW.getTime() + ++joins * 1000);
    const member = async (leagueId: string, username: string, data: { isBanned?: boolean; tag?: string } = {}) => {
        const userId = await addUser(username, data);
        await db.privateLeagueMember.create({ data: { leagueId, userId, joinedAt: joinedAt() } });
        return userId;
    };
    const player = async (leagueId: string, name: string, hidden = false) => {
        const userId = await addUser(name);
        await db.channelLeaguePlayer.create({ data: { leagueId, userId, name: `@${name}`, hidden, joinedAt: joinedAt() } });
        return userId;
    };
    const addGame = (id: number, day = "2026-12-22", status: "FINISHED" | "TIMED" | "POSTPONED" = "FINISHED") =>
        db.nhlGame.create({
            data: { id, season: SEASON, gameType: 2, week: 13, gameDate: new Date(day), startsAt: new Date(`${day}T23:00:00Z`), status, homeTeamId: 1, awayTeamId: 2, syncedAt: NOW },
        });
    const predict = (userId: string, gameId: number, pointsAwarded: number | null = null, pointsRule: string | null = null) =>
        db.nhlPrediction.create({ data: { userId, gameId, homeScore: 1, awayScore: 0, pointsAwarded, pointsRule } });
    const privateLeague = async (codes: string[]) =>
        (await db.privateLeague.create({
            data: { ownerId: owner, name: "Friends", inviteCode: crypto.randomUUID().slice(0, 10), members: { create: { userId: owner, joinedAt: NOW } }, tournaments: { create: codes.map((code) => ({ code })) } },
        })).id;
    const channelLeague = async () =>
        (await addChannelLeague(db, { ownerId: owner, code: crypto.randomUUID().slice(0, 10), name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" })).id;
    const ranking = async (leagueId: string, part: Parameters<typeof prizeRepository.ranking>[2]) =>
        (await prizeRepository.ranking(leagueId, (await prizeRepository.league(leagueId))!, part)).map((r) => [r.name, r.points, r.exact]);
    const WEEK = { from: "2026-12-21", to: "2026-12-27" };
    const periods = async (leagueId: string) =>
        (await prizeRepository.periods(leagueId)).map((p) => [p.kind, p.from, p.to, (p.prizes[0] as { text: string }).text]);
    const shown = async (leagueId: string, now = NOW) => {
        forgetTables(leagueId);
        return (await runningPrizes(leagueId, now)).map((p) => [p.kind, p.from, p.to, p.prizes.map((x) => x.holders)]);
    };

    beforeEach(async () => {
        await wipe();
        owner = await addUser("owner");
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: `T${id}`, logoUrl: "x.svg" })) });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("the ranking of a channel league: posted games only, Telegram players and members, no one hidden or banned", async () => {
        const league = await channelLeague();
        const ann = await player(league, "ann");
        const bob = await player(league, "bob");
        const eve = await player(league, "eve", true);
        await player(league, "idle");
        const carl = await member(league, "carl", { tag: "@Carl" });
        const bad = await member(league, "bad", { isBanned: true });
        await addGame(1);
        await addGame(2);
        await addGame(3, "2026-12-14");
        await db.channelLeagueGame.createMany({ data: [1, 3].map((gameId) => ({ leagueId: league, tournament: "NHL", gameId, day: new Date("2026-12-22") })) });
        for (const userId of [ann, bob, eve, carl, bad]) await predict(userId, 1, userId === carl ? 3 : 2, userId === carl ? "exact" : "goalDiff");
        await predict(ann, 2, 3, "exact"); // not posted
        await predict(bob, 3, 3, "exact"); // another week

        expect(await ranking(league, WEEK)).toEqual([["Carl", 3, 1], ["@ann", 2, 0], ["@bob", 2, 0]]);
        expect(await ranking(league, { tournament: "NHL", season: String(SEASON) })).toEqual([["@bob", 5, 1], ["Carl", 3, 1], ["@ann", 2, 0]]);
    });

    test("the ranking of a private league sums its tournaments, and only those with a prediction take part", async () => {
        const league = await privateLeague(["PL", "NHL"]);
        const ann = await member(league, "ann");
        const bob = await member(league, "bob", { tag: "Bobby" });
        await member(league, "idle");
        const stranger = await addUser("stranger");
        await db.competition.create({ data: { id: 2021, code: "PL", name: "PL", type: "LEAGUE" } });
        const season = (await db.season.create({ data: { competitionId: 2021, year: 2026 } })).id;
        await db.team.createMany({ data: [1, 2].map((id) => ({ id, name: `F${id}` })) });
        await db.match.create({ data: { id: 1, competitionId: 2021, seasonId: season, homeTeamId: 1, awayTeamId: 2, utcDate: new Date("2026-12-27T20:00:00Z"), status: "FINISHED" } });
        await addGame(1);
        await addGame(2, "2026-12-23", "POSTPONED");
        for (const userId of [ann, bob, stranger]) await predict(userId, 1, 1, "outcome");
        await predict(ann, 2); // a postponed game counts in the period it moves to
        await db.userPrediction.create({ data: { userId: bob, matchId: 1, homeScore: 1, awayScore: 0, pointsAwarded: 3, pointsRule: "exact" } });

        expect(await ranking(league, WEEK)).toEqual([["Bobby", 4, 1], ["@ann", 1, 0]]);
        expect(await ranking(league, { from: "2026-12-23", to: "2026-12-26" })).toEqual([]);
        expect(await ranking(league, { tournament: "PL", season })).toEqual([["Bobby", 3, 1]]);
    });

    test("where the owner chooses the games, the ticked ones count and those from before the choice", async () => {
        const league = await privateLeague(["PL", "NHL"]);
        const ann = await member(league, "ann");
        await db.competition.create({ data: { id: 2021, code: "PL", name: "PL", type: "LEAGUE" } });
        const seasonId = (await db.season.create({ data: { competitionId: 2021, year: 2026 } })).id;
        await db.team.createMany({ data: [1, 2].map((id) => ({ id, name: `F${id}` })) });
        await db.match.createMany({ data: [1, 2].map((id) => ({ id, competitionId: 2021, seasonId, homeTeamId: 1, awayTeamId: 2, utcDate: new Date("2026-12-26T20:00:00Z"), status: "FINISHED" as const })) });
        await db.userPrediction.createMany({ data: [1, 2].map((matchId) => ({ userId: ann, matchId, homeScore: 1, awayScore: 0, pointsAwarded: 3, pointsRule: "exact" })) });
        await addGame(1); // before the choice
        for (const id of [2, 3, 4]) await addGame(id, "2026-12-25");
        for (const id of [1, 2, 3, 4]) await predict(ann, id, 1, "outcome");
        const all = [["@ann", 10, 2]];
        expect(await ranking(league, WEEK)).toEqual(all);

        await db.privateLeague.update({ where: { id: league }, data: { chosenFrom: NOW } });
        await db.channelLeagueGame.createMany({ data: [
            { leagueId: league, tournament: "NHL", gameId: 2, selectedAt: NOW },
            { leagueId: league, tournament: "NHL", gameId: 3, day: new Date("2026-12-25") }, // posted while Telegram was on
            { leagueId: league, tournament: "PL", gameId: 1, selectedAt: NOW }, // not the NHL game with this id
        ] });
        expect(await ranking(league, WEEK)).toEqual([["@ann", 6, 1]]);
        const scope = (await prizeRepository.league(league))!;
        expect(await prizeRepository.periodGames(league, scope, WEEK)).toHaveLength(4);
        await db.privateLeague.update({ where: { id: league }, data: { chosenFrom: null } });
        expect(await ranking(league, WEEK)).toEqual(all);
    });

    test("only the owner sets prizes and the note", async () => {
        const league = await privateLeague(["NHL"]);
        const other = await addUser("other");
        expect(await savePrizes(league, other, { kind: "WEEK", ...rows("cap") }, NOW)).toBe("notOwner");
        expect(await removePrizes(league, other, { kind: "WEEK" }, NOW)).toBe("notOwner");
        expect(await savePrizeNote(league, other, "call me")).toBe(false);
        expect(await savePrizeNote(league, owner, "  write @me ")).toBe(true);
        expect(await savePrizeNote(league, owner, "x".repeat(201))).toBe(false);
        expect((await prizeRepository.league(league))!.note).toBe("write @me");
        expect(await periods(league)).toEqual([]);
    });

    test("a change on Monday is for the new week only, and switching off keeps the ended one", async () => {
        const league = await privateLeague(["NHL"]);
        expect(await savePrizes(league, owner, { kind: "WEEK", repeats: true, ...rows("jersey") }, NOW)).toBeNull();
        const monday = new Date("2026-12-28T12:00:00Z");
        expect(await savePrizes(league, owner, { kind: "WEEK", repeats: true, ...rows("cap") }, monday)).toBeNull();
        expect(await periods(league)).toEqual([["WEEK", "2026-12-21", "2026-12-27", "jersey"], ["WEEK", "2026-12-28", null, "cap"]]);
        expect(await removePrizes(league, owner, { kind: "WEEK" }, monday)).toBeNull();
        expect(await periods(league)).toEqual([["WEEK", "2026-12-21", "2026-12-27", "jersey"]]);
    });

    test("a picture goes away with the last prize that has it, and one of another league is refused", async () => {
        const league = await privateLeague(["NHL"]);
        const [a, b] = [1, 2].map(() => `${league}_${crypto.randomUUID()}.webp`);
        const save = (picture: string | undefined, now = NOW) =>
            savePrizes(league, owner, { kind: "WEEK", repeats: true, rows: [{ from: 1, to: 1, text: "car", picture }], bottom: null }, now);
        const removed = () => removePicture.mock.calls.splice(0).map(([key]) => key);
        const { privateLeagueRepository } = await import("../db/repositories/privateLeagueRepository");
        removed();

        expect(await save(`${crypto.randomUUID()}_${crypto.randomUUID()}.webp`)).toBe("notOwner");
        expect(await save(`${crypto.randomUUID()}.webp`)).toBe("notOwner");
        expect(await save(a)).toBeNull();
        expect(removed()).toEqual([]);
        expect(await save(b)).toBeNull();
        expect(removed()).toEqual([a]);
        const monday = new Date("2026-12-28T12:00:00Z");
        expect(await save(undefined, monday)).toBeNull(); // the ended week still has it
        expect(removed()).toEqual([]);
        expect(await privateLeagueRepository.delete(league, owner)).toEqual([b]);
    });

    test("who is on the places now, in a repeating week also weeks later", async () => {
        const league = await channelLeague();
        const ann = await player(league, "ann");
        const bob = await player(league, "bob");
        const carl = await player(league, "carl");
        await addGame(1);
        await db.channelLeagueGame.create({ data: { leagueId: league, tournament: "NHL", gameId: 1, day: new Date("2026-12-22") } });
        await predict(ann, 1, 3, "exact");
        await predict(bob, 1, 1, "outcome");
        await predict(carl, 1, 0);
        await savePrizes(league, owner, { kind: "WEEK", repeats: true, ...rows("cap") }, NOW);
        await savePrizes(league, owner, { kind: "DATES", from: "2027-01-01", to: "2027-01-31", ...rows("car") }, NOW);

        expect(await shown(league)).toEqual([
            ["WEEK", "2026-12-21", "2026-12-27", [["@ann", "@bob"], ["@carl"]]],
            ["DATES", "2027-01-01", "2027-01-31", [[], []]], // not begun
        ]);
        expect((await shown(league, new Date("2027-01-20T12:00:00Z")))[0]).toEqual(["WEEK", "2027-01-18", "2027-01-24", [[], []]]);
    });

    test("season prizes go with the running season and cannot be added when it is over", async () => {
        const league = await privateLeague(["NHL"]);
        const ann = await member(league, "ann");
        await addGame(1);
        await predict(ann, 1, 2, "goalDiff");
        const season = { kind: "SEASON" as const, tournament: "NHL" as const, ...rows("cup") };
        expect(await savePrizes(league, owner, { ...season, tournament: "PL" }, NOW)).toBe("tournament");
        expect(await savePrizes(league, owner, season, NOW)).toBeNull();
        expect((await prizeSettings(league, NOW))!.seasonTournaments).toEqual(["NHL"]);
        expect(await shown(league)).toEqual([["SEASON", null, null, [["@ann"], []]]]);

        const later = new Date("2027-01-10T12:00:00Z"); // no planned game, the last one weeks ago
        expect(await savePrizes(league, owner, season, later)).toBe("seasonOver");
        expect(await shown(league, later)).toEqual([]);
        expect(await periods(league)).toHaveLength(1); // waits to be closed
    });
});
