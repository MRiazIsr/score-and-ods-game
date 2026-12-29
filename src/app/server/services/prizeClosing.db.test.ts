import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type MatchStatus } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("closing the periods with prizes", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { closePrizePeriods } = await import("./prizeClosing");
    const { savePrizes, removePrizes, prizeView, leagueMarks, prizeWinners, markHanded } = await import("./prizes");
    const { prizeRepository } = await import("../db/repositories/prizeRepository");
    const { forgetTables } = await import("./tableCache");

    const NOW = new Date("2026-12-24T12:00:00Z"); // Thursday
    const MONDAY = new Date("2026-12-28T12:00:00Z");
    const rows = (text: string) => ({ rows: [{ from: 1, to: 2, text }], bottom: { place: 1, text: "candy" } });
    const WEEK = { kind: "WEEK" as const, repeats: true, ...rows("cap") };

    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany();
    };
    let owner: string, league: string, joins = 0;
    const player = async (name: string, telegramId?: string) => {
        const userId = (await db.user.create({ data: { username: name, telegramId } })).id;
        await db.channelLeaguePlayer.create({ data: { leagueId: league, userId, name: `@${name}`, joinedAt: new Date(NOW.getTime() + ++joins * 1000) } });
        return userId;
    };
    const addGame = async (id: number, day = "2026-12-22", status: MatchStatus = "FINISHED", season = 20262027) => {
        await db.nhlGame.create({
            data: { id, season, gameType: 2, week: 13, gameDate: new Date(day), startsAt: new Date(`${day}T23:00:00Z`), status, homeTeamId: 1, awayTeamId: 2, syncedAt: NOW },
        });
        await db.channelLeagueGame.create({ data: { leagueId: league, tournament: "NHL", gameId: id, day: new Date(day) } });
    };
    const predict = (userId: string, gameId: number, pointsAwarded: number | null) =>
        db.nhlPrediction.create({ data: { userId, gameId, homeScore: 1, awayScore: 0, pointsAwarded, pointsRule: pointsAwarded ? "exact" : "miss" } });
    /** Ann 3 points, Bob 2, Carl 0 in one game of this week. */
    const aWeek = async () => {
        await addGame(1);
        const [ann, bob, carl] = [await player("ann", "11"), await player("bob"), await player("carl")];
        await predict(ann, 1, 3);
        await predict(bob, 1, 2);
        await predict(carl, 1, 0);
        return { ann, bob, carl };
    };
    const awards = async () =>
        (await db.prizeAward.findMany({ orderBy: [{ to: "asc" }, { fromBottom: "asc" }, { place: "asc" }] }))
            .map((a) => [a.to.toISOString().slice(0, 10), a.place, a.name, a.prize]);
    const periods = async () => (await prizeRepository.periods(league)).map((p) => [p.kind, p.from, p.to]);
    const ANN_BOB_CARL = (to: string, prize = "cap") => [[to, 1, "@ann", prize], [to, 2, "@bob", prize], [to, 3, "@carl", "candy"]];

    beforeEach(async () => {
        await wipe();
        owner = (await db.user.create({ data: { username: "owner" } })).id;
        league = (await addChannelLeague(db, { ownerId: owner, code: crypto.randomUUID().slice(0, 10), name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" })).id;
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: `T${id}`, logoUrl: "x.svg" })) });
        forgetTables(league);
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("players of the widget: no email, no prize; one email, one prize; the email stays as it was", async () => {
        const { userRepository } = await import("../db/repositories/userRepository");
        const mark = async (username: string, email: string | null) => {
            const made = await userRepository.createWidgetPlayer({ leagueId: league, keyHash: username, username, name: "Mark", email });
            if (made === "taken") throw new Error();
            return made.id;
        };
        await addGame(1);
        const [none, first, again] = [await mark("none", null), await mark("first", "m@example.com"), await mark("again", "m@example.com")];
        const ann = await player("ann", "11");
        for (const [id, points] of [[none, 3], [first, 2], [again, 1], [ann, 1]] as const) await predict(id, 1, points);
        await savePrizes(league, owner, { ...WEEK, bottom: null }, NOW);
        await closePrizePeriods(MONDAY);
        await userRepository.setWidgetEmail(first, "thief@example.com");
        const list = await prizeWinners(league, owner, "en");
        expect(list.map((w) => [w.place, w.name, w.mail])).toEqual([[1, "Mark @first", "m@example.com"], [2, "@ann", null]]);
        expect(JSON.stringify(await prizeView(league, "en", first, MONDAY))).not.toContain("example.com");
    });

    test("a repeating week is closed once, and runs on", async () => {
        await aWeek();
        await savePrizes(league, owner, WEEK, NOW);
        expect(await closePrizePeriods(NOW)).toEqual({ closed: 0, failed: 0 }); // still running
        expect(await closePrizePeriods(MONDAY)).toEqual({ closed: 1, failed: 0 });
        expect(await closePrizePeriods(MONDAY)).toEqual({ closed: 0, failed: 0 });
        expect(await awards()).toEqual(ANN_BOB_CARL("2026-12-27"));
        expect(await periods()).toEqual([["WEEK", "2026-12-28", null]]);
    });

    test("weeks that were missed are closed one by one, a week without games without winners", async () => {
        await aWeek();
        await savePrizes(league, owner, WEEK, NOW);
        expect(await closePrizePeriods(new Date("2027-01-12T12:00:00Z"))).toEqual({ closed: 3, failed: 0 });
        expect(await awards()).toEqual(ANN_BOB_CARL("2026-12-27"));
        expect(await periods()).toEqual([["WEEK", "2027-01-11", null]]);
    });

    test("a single week added in the middle of it counts from Monday, and goes", async () => {
        await aWeek();
        await savePrizes(league, owner, { ...WEEK, repeats: false }, NOW);
        await closePrizePeriods(MONDAY);
        expect(await awards()).toEqual(ANN_BOB_CARL("2026-12-27"));
        expect(await periods()).toEqual([]);
    });

    test("a stuck game and late points are waited for, up to 48 hours", async () => {
        const { ann } = await aWeek();
        await addGame(2, "2026-12-27", "IN_PLAY");
        await savePrizes(league, owner, WEEK, NOW);
        expect((await closePrizePeriods(MONDAY)).closed).toBe(0);
        await db.nhlGame.update({ where: { id: 2 }, data: { status: "FINISHED" } });
        await predict(ann, 2, null);
        expect((await closePrizePeriods(MONDAY)).closed).toBe(0); // points still awaited
        expect((await closePrizePeriods(new Date("2026-12-30T12:00:00Z"))).closed).toBe(1);
        expect(await awards()).toEqual(ANN_BOB_CARL("2026-12-27"));
    });

    test("a postponed game does not hold the week", async () => {
        await aWeek();
        await addGame(2, "2026-12-27", "POSTPONED");
        await savePrizes(league, owner, WEEK, NOW);
        expect((await closePrizePeriods(MONDAY)).closed).toBe(1);
    });

    test("prizes changed or switched off after the end do not touch the ended week", async () => {
        await aWeek();
        await savePrizes(league, owner, WEEK, NOW);
        await savePrizes(league, owner, { ...WEEK, ...rows("car") }, MONDAY);
        await removePrizes(league, owner, { kind: "WEEK" }, MONDAY);
        await closePrizePeriods(MONDAY);
        expect(await awards()).toEqual(ANN_BOB_CARL("2026-12-27"));
    });

    test("own dates", async () => {
        await aWeek();
        await savePrizes(league, owner, { kind: "DATES", from: "2026-12-24", to: "2026-12-25", ...rows("cap") }, new Date("2026-12-21T12:00:00Z")).catch(() => {});
        await addGame(3, "2026-12-24");
        await predict((await db.user.findUniqueOrThrow({ where: { username: "bob" } })).id, 3, 3);
        await closePrizePeriods(MONDAY);
        // Only those with a prediction in these days take part.
        expect(await awards()).toEqual([["2026-12-25", 1, "@bob", "cap"]]);
    });

    test("a season is closed also when the next one is loaded", async () => {
        await aWeek();
        await savePrizes(league, owner, { kind: "SEASON", tournament: "NHL", ...rows("cup") }, NOW);
        await addGame(9, "2027-09-01", "TIMED", 20272028);
        expect((await closePrizePeriods(new Date("2026-12-28T12:00:00Z"))).closed).toBe(0); // the last game was 6 days ago
        expect((await closePrizePeriods(new Date("2027-01-10T12:00:00Z"))).closed).toBe(1);
        expect(await awards()).toEqual(ANN_BOB_CARL("2026-12-22", "cup"));
    });

    test("hidden, banned and removed players", async () => {
        const { ann, bob } = await aWeek();
        const dan = await player("dan");
        await predict(dan, 1, 1);
        await savePrizes(league, owner, WEEK, NOW);
        await db.channelLeaguePlayer.update({ where: { leagueId_userId: { leagueId: league, userId: ann } }, data: { hidden: true } });
        await closePrizePeriods(MONDAY);
        // Ann was hidden before the closing: Bob is first.
        expect((await awards()).map((a) => a[2])).toEqual(["@bob", "@dan", "@carl"]);

        // Banned afterwards: gone for the players, kept for the owner.
        await db.channelLeaguePlayer.delete({ where: { leagueId_userId: { leagueId: league, userId: bob } } });
        await db.leagueBan.create({ data: { leagueId: league, userId: bob, bannedById: owner, name: "@bob" } });
        const view = await prizeView(league, "ru", dan, MONDAY);
        expect(view.winners.map((w) => w.list.map((x) => [x.name, x.place, x.mine]))).toEqual([[["@dan", 2, true], ["@carl", 3, false]]]);
        expect((await prizeWinners(league, owner, "ru")).map((w) => w.name)).toEqual(["@bob", "@dan", "@carl"]);
    });

    test("the winner is told, the marks are collected, and only the owner sees and sets who got the prize", async () => {
        const { ann, carl } = await aWeek();
        await prizeRepository.setNote(league, owner, "write @me");
        await savePrizes(league, owner, WEEK, NOW);
        await closePrizePeriods(MONDAY);
        await addGame(2, "2026-12-29");
        await predict(ann, 2, 3);
        await closePrizePeriods(new Date("2027-01-04T12:00:00Z"));

        const view = await prizeView(league, "ru", ann, new Date());
        expect([view.note, view.won.map((w) => w.prize)]).toEqual(["write @me", ["cap", "cap"]]);
        expect((await prizeView(league, "ru", null, new Date())).note).toBeNull();
        expect(await leagueMarks(league, MONDAY)).toMatchObject({ [ann]: { cups: [2, 0, 0], candies: 0 }, [carl]: { cups: [0, 0, 0], candies: 1 } });

        const mine = (await prizeWinners(league, owner, "ru")).find((w) => w.name === "@ann")!;
        expect(mine.chat).toBeNull(); // "ann" is too short for a Telegram username
        expect(await markHanded(league, ann, mine.id, true)).toBe(false);
        expect(await markHanded(league, owner, mine.id, true)).toBe(true);
        const after = await prizeWinners(league, owner, "ru");
        expect(after.at(-1)).toMatchObject({ id: mine.id, handed: expect.any(String) });
        expect(await prizeWinners(league, ann, "ru")).toEqual([]);
        expect(await markHanded(league, owner, mine.id, false)).toBe(true);
    });
});
