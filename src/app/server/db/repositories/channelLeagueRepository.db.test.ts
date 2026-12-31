import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { standardRules } from "@/app/server/modules/scoring";
import type { ChannelSettings } from "./channelLeagueRepository";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("channelLeagueRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { channelLeagueRepository: leagues, MAX_CHANNEL_LEAGUES } = await import("./channelLeagueRepository");
    const { matchesToTick } = await import("@/app/server/modules/leagues/choice");
    const { leagueTables } = await import("@/app/server/modules/leagues/table");
    const { channelTableRepository: tables } = await import("./channelTableRepository");
    const { privateLeagueRepository: site, MAX_MEMBERS } = await import("./privateLeagueRepository");

    const NOW = new Date("2026-12-24T12:00:00Z");
    const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
    const settings: ChannelSettings = { mode: "ALL", timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
    const chat = { id: -1001234567890, title: "Hockey at night", username: "hockey" };

    let owner: string, stranger: string, league: string;
    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany(); // first: bet slips of other suites hold matches
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addUser = async (username: string) => (await db.user.create({ data: { username } })).id;
    const addLeague = async (ownerId = owner) => {
        const { id } = (await site.create(ownerId, "Ice", ["NHL"]))!;
        expect(await leagues.switchOn(id, ownerId, settings)).toBe(true);
        return id;
    };
    const get = (id = league) => db.channelLeague.findUniqueOrThrow({ where: { id } });
    const addGames = async (...ids: number[]) => {
        await db.nhlTeam.createMany({
            data: [1, 2].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, abbrev: `T${id}`, logoUrl: "x.svg" })),
        });
        await db.nhlGame.createMany({
            data: ids.map((id) => ({
                id, season: 20262027, gameType: 2, week: 13, gameDate: NOW, startsAt: later(600), status: "TIMED" as const,
                homeTeamId: 1, awayTeamId: 2, syncedAt: NOW,
            })),
        });
    };
    const games = async () =>
        (await db.channelLeagueGame.findMany({ where: { leagueId: league }, orderBy: { gameId: "asc" } })).map((g) => [g.gameId, g.selectedAt, g.day !== null]);
    const connect = async (id = league, ownerId = owner, telegramId = "42", target = chat, now = NOW) => {
        const code = (await leagues.newConnectCode(id, ownerId, now))!;
        expect(await leagues.claimConnectCode(code, telegramId, now)).toEqual({ name: "Ice" });
        return leagues.bindChannel(telegramId, target, now);
    };

    beforeEach(async () => {
        await wipe();
        await db.competition.create({ data: { id: 2021, code: "PL", name: "PL", type: "LEAGUE" } });
        [owner, stranger] = [await addUser("owner"), await addUser("stranger")];
        league = await addLeague();
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("on in a fourth league is refused, also in parallel, until it is off in another one", async () => {
        const ids: string[] = [];
        for (let i = 0; i <= MAX_CHANNEL_LEAGUES; i++) ids.push((await site.create(stranger, `L${i}`, ["PL"]))!.id);
        const done = await Promise.all(ids.map((id) => leagues.switchOn(id, stranger, settings)));
        expect(done.filter((d) => d === "tooMany")).toHaveLength(1);
        expect(await db.channelLeague.count({ where: { ownerId: stranger } })).toBe(MAX_CHANNEL_LEAGUES);
        const left = ids[done.indexOf("tooMany")];
        expect(await leagues.switchOff(ids[done.indexOf(true)], stranger)).toBe(true);
        expect(await leagues.switchOn(left, stranger, settings)).toBe(true);
    });

    test("switched off, the league is a usual one, and switched on again it has everything back", async () => {
        await addGames(1, 2);
        await connect();
        await site.selectGames(league, owner, [1], NOW);
        await db.channelLeaguePlayer.create({ data: { leagueId: league, userId: stranger, name: "S" } });
        const { code } = await get();
        const invited = async () => (await site.findAllForMember(owner))[0];
        expect(await invited()).toMatchObject({ channel: { chatTitle: chat.title }, wasInTelegram: true });
        expect(await leagues.lastSettings(league, owner)).toBeNull();

        expect(await leagues.switchOff(league, stranger)).toBe(false);
        const open = (await leagues.newConnectCode(league, owner, NOW))!;
        await leagues.claimConnectCode(open, "42", NOW);
        expect(await leagues.switchOff(league, owner)).toBe(true);
        expect(await leagues.switchOff(league, owner)).toBe(false);
        expect(await invited()).toMatchObject({ channel: null, wasInTelegram: true });
        expect((await site.findForMember(league, owner))!.channel).toBeNull();
        // What an open page or an open bot could still ask for.
        expect(await leagues.findForOwner(league, owner)).toBeNull();
        expect(await leagues.findByCode(code)).toBeNull();
        expect(await leagues.connected()).toEqual([]);
        expect(await leagues.saveSettings(league, owner, { ...settings, mode: "SELECTED" }, NOW)).toBe(false);
        expect(await leagues.newConnectCode(league, owner, NOW)).toBeNull();
        expect(await leagues.bindChannel("42", chat, NOW)).toEqual({ ok: false, reason: "noCode" });
        expect(await leagues.lastSettings(league, stranger)).toBeNull();
        expect(await leagues.lastSettings(league, owner)).toEqual({ timeZone: settings.timeZone, gamesTime: settings.gamesTime, resultsTime: settings.resultsTime });
        // The channel is free for another league of the owner.
        const second = await addLeague();
        expect(await connect(second)).toEqual({ ok: true, name: "Ice" });
        expect(await leagues.switchOff(second, owner)).toBe(true);

        expect(await leagues.switchOn(league, owner, { ...settings, gamesTime: "15:00" })).toBe(true);
        expect(await get()).toMatchObject({ isOn: true, code, gamesTime: "15:00", chatId: null, chatTitle: chat.title });
        expect(await games()).toEqual([[1, NOW, false]]);
        expect(await db.channelLeaguePlayer.count()).toBe(1);
        expect(await connect(league, owner, "42", chat, later(5))).toEqual({ ok: true, name: "Ice" });
        expect(await get()).toMatchObject({ activeFrom: later(5), resultsFrom: later(5) });
    });

    test("a binding and a switch-off at once never leave a channel on a league that is off", async () => {
        for (let i = 0; i < 10; i++) {
            await leagues.claimConnectCode((await leagues.newConnectCode(league, owner, NOW))!, "42", NOW);
            await Promise.all([leagues.bindChannel("42", chat, NOW), leagues.switchOff(league, owner)]);
            expect(await get()).toMatchObject({ isOn: false, chatId: null });
            await leagues.switchOn(league, owner, settings);
        }
    });

    test("only the owner switches it on, and a stale page changes nothing in a league that is on", async () => {
        const { id } = (await site.create(owner, "Friends", ["PL"]))!;
        expect(await leagues.switchOn(id, stranger, settings)).toBe(false);
        expect(await db.channelLeague.count({ where: { id } })).toBe(0);
        expect(await leagues.switchOn(id, owner, settings)).toBe(true);
        expect(await get(id)).toMatchObject({ ...settings, name: "Friends", ownerId: owner, isOn: true });
        await connect();
        expect(await leagues.switchOn(league, owner, { ...settings, gamesTime: "20:00" })).toBe(true);
        expect(await get()).toMatchObject({ gamesTime: "12:00", chatId: BigInt(chat.id), activeFrom: NOW });
    });

    test("the table: all matches, then only the posted ones, then all again with the players from Telegram", async () => {
        await addGames(1, 2);
        const { id } = (await site.create(owner, "Friends", ["NHL"]))!;
        const fan = await addUser("fan");
        await db.nhlGame.updateMany({ data: { status: "FINISHED" } });
        for (const [userId, gameId, points] of [[owner, 1, 3], [owner, 2, 2], [fan, 1, 1], [fan, 2, 1]] as const) {
            await db.nhlPrediction.create({ data: { userId, gameId, homeScore: 1, awayScore: 0, pointsAwarded: points, pointsRule: "exact" } });
        }
        const table = async (channel: boolean) => {
            const scope = { tournaments: ["NHL" as const], channel, rules: standardRules };
            const rows = await leagueTables.table(id, scope, await leagueTables.parts(scope, "all", NOW));
            expect(await tables.playerCount(id, scope)).toBe(rows.length);
            return rows.map((r) => [r.name, r.points]);
        };
        expect(await table(false)).toEqual([["@owner", 5]]);
        await leagues.switchOn(id, owner, settings);
        expect(await table(true)).toEqual([]);
        await db.channelLeagueGame.create({ data: { leagueId: id, tournament: "NHL", gameId: 1, day: NOW } });
        await db.channelLeaguePlayer.create({ data: { leagueId: id, userId: fan, name: "Fan" } });
        expect(await table(true)).toEqual([["owner", 3], ["Fan", 1]]);
        await leagues.switchOff(id, owner);
        expect(await table(false)).toEqual([["@owner", 5], ["Fan", 2]]);
        // An account that is a member too stands there once, and a hidden one not at all.
        await db.privateLeagueMember.create({ data: { leagueId: id, userId: fan } });
        expect(await table(false)).toEqual([["@owner", 5], ["Fan", 2]]);
        expect(await tables.setHidden(id, owner, fan, true)).toBe(true);
        expect(await table(false)).toEqual([["@owner", 5]]);
        const { first } = await tables.playersForAdmin(id, { tournaments: ["NHL"], channel: false, rules: standardRules }, NOW, 10);
        expect(first.map((p) => [p.name, p.hidden])).toEqual([["Fan", true], ["@owner", false]]);
    });

    test("it is a league of the site: private, with its tournaments, the owner as member and an invite code of its own", async () => {
        const [mine] = await site.findAllForMember(owner);
        expect(mine).toMatchObject({ id: league, name: "Ice", ownerId: owner, isPublic: false, tournaments: [{ code: "NHL" }], channel: { chatId: null } });
        expect(mine.inviteCode).not.toBe((await get()).code);
        expect(await site.setTournaments(league, stranger, ["PL"])).toBe(false);
        expect(await site.setTournaments(league, owner, ["PL", "CL"])).toBe(true);
        expect((await leagues.findForOwner(league, owner))!.tournaments).toEqual(["PL", "CL"]);
        expect((await get()).activeFrom).toBeNull(); // not connected yet
    });

    test("the name is one, also when it changes while Telegram is off", async () => {
        const names = async () => [(await get()).name, (await site.findAllForMember(owner))[0].name];
        expect(await site.rename(league, owner, "Puck")).toBe(true);
        expect(await names()).toEqual(["Puck", "Puck"]);
        expect(await site.rename(league, stranger, "Mine")).toBe(false);
        await leagues.switchOff(league, owner);
        expect(await site.rename(league, owner, "Night")).toBe(true);
        await leagues.switchOn(league, owner, settings);
        expect(await names()).toEqual(["Night", "Night"]);
    });

    test("more than 100 members can join", async () => {
        await db.$executeRaw`INSERT INTO users (id, username, updated_at) SELECT gen_random_uuid(), 'm' || i, now() FROM generate_series(1, ${MAX_MEMBERS}::int) i`;
        await db.$executeRaw`INSERT INTO private_league_members (league_id, user_id) SELECT ${league}::uuid, id FROM users WHERE username LIKE 'm%'`;
        const { inviteCode } = await db.privateLeague.findUniqueOrThrow({ where: { id: league } });
        expect(await site.join(inviteCode, stranger)).toEqual({ ok: true, leagueId: league });
        const seen = (await site.findForMember(league, owner))!;
        expect([seen.members.length, seen._count.members, seen.members.at(-1)!.userId]).toEqual([MAX_MEMBERS, MAX_MEMBERS + 2, stranger]);
    });

    test("only the owner sees and changes a league", async () => {
        await addGames(1);
        const { code } = await get();
        expect(await leagues.findForOwner(league, owner)).toMatchObject({ name: "Ice", chatId: null, activeFrom: null, resultsFrom: null });
        expect((await leagues.findByCode(code))?.id).toBe(league);
        expect(await leagues.findByCode("nosuchcode")).toBeNull();
        expect(await leagues.findForOwner(league, stranger)).toBeNull();
        expect(await leagues.saveSettings(league, stranger, { ...settings, mode: "SELECTED" }, NOW)).toBe(false);
        expect(await site.selectGames(league, stranger, [1], NOW)).toBe(false);
        expect(await leagues.newConnectCode(league, stranger, NOW)).toBeNull();
        expect(await site.delete(league, stranger)).toBeNull();
        expect(await site.setGameMode(league, stranger, "SELECTED", NOW)).toBe(false);
        expect((await leagues.findForOwner(league, owner))!.mode).toBe("ALL");
        expect(await games()).toEqual([]);
        expect(await site.delete(league, owner)).toEqual([]);
        expect(await db.channelLeague.count({ where: { ownerId: owner } })).toBe(0);
    });

    test("a code works for one Telegram account and one hour", async () => {
        const code = (await leagues.newConnectCode(league, owner, NOW))!;
        expect((await db.channelConnectCode.findFirstOrThrow()).codeHash).toMatch(/^[0-9a-f]{64}$/);
        expect(await leagues.claimConnectCode(code, "42", NOW)).toEqual({ name: "Ice" });
        expect(await leagues.claimConnectCode(code, "42", later(59))).toEqual({ name: "Ice" });
        expect(await leagues.claimConnectCode(code, "43", NOW)).toBeNull();
        expect(await leagues.claimConnectCode(code, "42", later(61))).toBeNull();
        expect(await leagues.bindChannel("42", chat, later(61))).toEqual({ ok: false, reason: "noCode" });
        const next = (await leagues.newConnectCode(league, owner, NOW))!;
        expect(await leagues.claimConnectCode(code, "42", NOW)).toBeNull();
        expect(await leagues.bindChannel("42", chat, NOW)).toEqual({ ok: false, reason: "noCode" });
        expect(await leagues.claimConnectCode(next, "42", NOW)).toEqual({ name: "Ice" });
    });

    test("binding uses up the code and sets where the posts start", async () => {
        expect(await leagues.connected()).toEqual([]);
        expect(await connect()).toEqual({ ok: true, name: "Ice" });
        expect(await get()).toMatchObject({ chatId: BigInt(chat.id), chatTitle: chat.title, chatUsername: "hockey", activeFrom: NOW, resultsFrom: NOW });
        expect((await leagues.connected()).map((l) => l.id)).toEqual([league]);
        expect(await leagues.bindChannel("42", chat, NOW)).toEqual({ ok: false, reason: "noCode" });
    });

    test("binding uses up every code of the account, so an older league cannot follow", async () => {
        const second = await addLeague();
        for (const [id, telegramId] of [[league, "42"], [second, "42"]]) {
            expect(await leagues.claimConnectCode((await leagues.newConnectCode(id, owner, NOW))!, telegramId, NOW)).toEqual({ name: "Ice" });
        }
        const foreign = await addLeague(stranger);
        await leagues.claimConnectCode((await leagues.newConnectCode(foreign, stranger, NOW))!, "43", NOW);
        expect(await leagues.bindChannel("42", chat, NOW)).toEqual({ ok: true, name: "Ice" });
        expect(await leagues.bindChannel("42", { ...chat, id: -100555 }, NOW)).toEqual({ ok: false, reason: "noCode" });
        expect((await db.channelConnectCode.findMany()).map((c) => c.telegramId)).toEqual(["43"]);
    });

    test("the league named last is the one that is bound, and each link works again", async () => {
        const second = await addLeague();
        await db.channelLeague.update({ where: { id: second }, data: { name: "Theirs" } });
        const first = (await leagues.newConnectCode(league, owner, NOW))!;
        // Made later, so it expires later: the time of the claim decides, not that.
        const other = (await leagues.newConnectCode(second, owner, later(1)))!;
        expect(await leagues.claimConnectCode(first, "42", later(2))).toEqual({ name: "Ice" });
        expect(await leagues.claimConnectCode(other, "42", later(3))).toEqual({ name: "Theirs" });
        expect(await leagues.claimConnectCode(first, "43", later(3))).toBeNull();
        expect(await leagues.claimConnectCode(first, "42", later(4))).toEqual({ name: "Ice" });
        expect(await leagues.bindChannel("42", chat, later(5))).toEqual({ ok: true, name: "Ice" });
        expect((await get(second)).chatId).toBeNull();
        expect(await db.channelConnectCode.count()).toBe(0);
    });

    test("a code of a banned or deleted owner is not claimed", async () => {
        const code = (await leagues.newConnectCode(league, owner, NOW))!;
        for (const data of [{ isBanned: true }, { isBanned: false, isDeleted: true }]) {
            await db.user.update({ where: { id: owner }, data });
            expect(await leagues.claimConnectCode(code, "42", NOW)).toBeNull();
        }
        expect((await db.channelConnectCode.findFirstOrThrow()).telegramId).toBeNull();
    });

    test("a league of a banned or deleted owner is not served", async () => {
        await connect();
        for (const data of [{ isBanned: true }, { isBanned: false, isDeleted: true }]) {
            await db.user.update({ where: { id: owner }, data });
            expect(await leagues.connected()).toEqual([]);
        }
    });

    test("a channel of another league is refused", async () => {
        await connect();
        const second = await addLeague();
        expect(await connect(second)).toEqual({ ok: false, reason: "taken" });
        expect((await get(second)).chatId).toBeNull();
        await leagues.disconnect(chat.id + 1);
        expect((await get()).chatId).toBe(BigInt(chat.id));
        await leagues.disconnect(chat.id);
        expect(await get()).toMatchObject({ chatId: null, chatTitle: chat.title, chatUsername: "hockey" });
        // The refused code is still there, for this or another channel.
        expect(await leagues.bindChannel("42", chat, NOW)).toEqual({ ok: true, name: "Ice" });
        expect((await get(second)).chatId).toBe(BigInt(chat.id));
    });

    test("binding the same league again keeps games and players", async () => {
        await addGames(1);
        await connect();
        await site.selectGames(league, owner, [1], NOW);
        await db.channelLeaguePlayer.create({ data: { leagueId: league, userId: stranger, name: "S" } });
        expect(await connect()).toEqual({ ok: true, name: "Ice" });
        expect(await connect(league, owner, "42", { id: -100555, title: "Other", username: null }, later(5))).toEqual({ ok: true, name: "Ice" });
        expect(await get()).toMatchObject({ chatId: BigInt(-100555), chatUsername: null, activeFrom: later(5), resultsFrom: later(5) });
        expect(await games()).toEqual([[1, NOW, false]]);
        expect(await db.channelLeaguePlayer.count()).toBe(1);
    });

    test("a change moves the start of the posts it is about", async () => {
        expect(await leagues.saveSettings(league, owner, { ...settings, gamesTime: "13:00", resultsTime: "10:00", mode: "SELECTED" }, NOW)).toBe(true);
        expect(await get()).toMatchObject({ activeFrom: null, resultsFrom: null });
        await leagues.saveSettings(league, owner, settings, NOW);
        await connect();
        let current = settings;
        let [activeFrom, resultsFrom] = [NOW, NOW];
        const changes: [Partial<ChannelSettings>, boolean, boolean][] = [
            [{ mode: "SELECTED" }, true, false], [{ gamesTime: "14:00" }, true, false],
            [{ resultsTime: "10:00" }, false, true], [{ timeZone: "Asia/Vladivostok" }, true, true],
        ];
        for (const [i, [change, games, results]] of changes.entries()) {
            const now = later(i + 1);
            await leagues.saveSettings(league, owner, (current = { ...current, ...change }), now);
            if (games) activeFrom = now;
            if (results) resultsFrom = now;
            expect(await get()).toMatchObject({ ...change, activeFrom, resultsFrom });
        }
    });

    test("to tick: the open and the posted games of the first two weeks that have some", async () => {
        await addGames(1, 2, 3, 4, 5, 6);
        await db.nhlGame.update({ where: { id: 3 }, data: { status: "POSTPONED" } });
        for (const [id, days] of [[5, 14], [6, 21]]) await db.nhlGame.update({ where: { id }, data: { startsAt: later(days * 24 * 60) } });
        await site.selectGames(league, owner, [1, 2], NOW);
        await db.channelLeagueGame.update({ where: { leagueId_tournament_gameId: { leagueId: league, tournament: "NHL", gameId: 1 } }, data: { day: NOW } });
        const shown = async (id: string, now: Date) =>
            (await matchesToTick({ id, tournaments: ["NHL"] }, now)).map((g) => [g.match.id, g.ticked, g.posted]);
        expect(await shown(league, NOW)).toEqual([[1, true, true], [2, true, false], [4, false, false], [5, false, false]]);
        expect(await shown(league, later(601))).toEqual([[1, true, true], [5, false, false]]);
        expect(await shown(await addLeague(), NOW)).toEqual([[1, false, false], [2, false, false], [4, false, false], [5, false, false]]);
        // In a break the next weeks move up.
        expect(await shown(await addLeague(), later(7 * 24 * 60))).toEqual([[5, false, false], [6, false, false]]);
    });

    test("replacing ticks keeps posted games and the time of the ticks that stay", async () => {
        await addGames(1, 2, 3, 4);
        expect(await site.selectGames(league, owner, [1, 2, 2, 999], NOW)).toBe(true);
        expect(await games()).toEqual([[1, NOW, false], [2, NOW, false]]);
        await db.channelLeagueGame.update({ where: { leagueId_tournament_gameId: { leagueId: league, tournament: "NHL", gameId: 1 } }, data: { day: NOW } });
        await db.channelLeagueGame.create({ data: { leagueId: league, tournament: "NHL", gameId: 4, day: NOW } });
        expect(await site.selectGames(league, owner, [2, 3, 4], later(1))).toBe(true);
        expect(await games()).toEqual([[1, NOW, true], [2, NOW, false], [3, later(1), false], [4, null, true]]);
        expect(await site.selectGames(league, owner, [], later(2))).toBe(true);
        expect(await games()).toEqual([[1, NOW, true], [4, null, true]]);
    });

    test("a match that has started keeps its tick, gets no new one, and neither does a postponed one", async () => {
        await addGames(1, 2, 3, 4, 5);
        await site.selectGames(league, owner, [1, 2, 3], NOW);
        await db.nhlGame.updateMany({ where: { id: { in: [1, 4] } }, data: { startsAt: later(1) } });
        await db.nhlGame.update({ where: { id: 2 }, data: { status: "POSTPONED" } });
        expect(await site.selectGames(league, owner, [4, 5], later(2))).toBe(true);
        expect(await games()).toEqual([[1, NOW, false], [2, NOW, false], [5, later(2), false]]);
    });

    test("the choice belongs to the league: it is there before Telegram, with it and after it", async () => {
        const { id } = (await site.create(owner, "Friends", ["NHL"]))!;
        const chosenFrom = async () => (await db.privateLeague.findUniqueOrThrow({ where: { id } })).chosenFrom;
        await addGames(1);
        expect(await chosenFrom()).toBeNull();
        expect(await site.setGameMode(id, owner, "SELECTED", NOW)).toBe(true);
        expect(await site.selectGames(id, owner, [1], NOW)).toBe(true);
        expect((await matchesToTick({ id, tournaments: ["NHL"] }, NOW)).map((g) => [g.match.id, g.ticked])).toEqual([[1, true]]);
        // Once more, also by Telegram: what has counted since the first time goes on counting.
        expect(await site.setGameMode(id, owner, "SELECTED", later(1))).toBe(true);
        expect(await leagues.switchOn(id, owner, { ...settings, mode: "SELECTED" }, later(2))).toBe(true);
        expect(await chosenFrom()).toEqual(NOW);
        expect((await leagues.findForOwner(id, owner))!.mode).toBe("SELECTED");

        await connect();
        await db.channelLeague.updateMany({ where: { id }, data: { activeFrom: NOW } });
        expect(await site.setGameMode(id, owner, "SELECTED", later(3))).toBe(true);
        expect((await get(id)).activeFrom).toEqual(NOW);
        expect(await site.setGameMode(id, owner, "ALL", later(4))).toBe(true);
        expect(await get(id)).toMatchObject({ mode: "ALL", activeFrom: later(4) });
        expect((await leagues.findForOwner(id, owner))!.mode).toBe("ALL");
        expect(await leagues.saveSettings(id, owner, { ...settings, mode: "SELECTED" }, later(5))).toBe(true);
        expect(await leagues.switchOff(id, owner)).toBe(true);
        expect(await chosenFrom()).toEqual(later(5));
        expect(await db.channelLeagueGame.count({ where: { leagueId: id } })).toBe(1);
        expect(await site.delete(id, owner)).toEqual([]);
        expect(await db.channelLeagueGame.count()).toBe(0);
    });
});
