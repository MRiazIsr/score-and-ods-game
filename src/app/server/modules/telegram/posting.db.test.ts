import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { type ChannelGameMode, type ChannelLeague, type Prisma, PrismaClient } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { BotApi, SendResult } from "./botApi";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("channelPosting", async () => {
    if (!url) return;
    // Another zone for the sessions of the app: what it writes must not depend on it.
    const appUrl = new URL(url);
    appUrl.searchParams.set("options", "-c TimeZone=Asia/Tokyo");
    process.env.DATABASE_URL = appUrl.href.replace(/\+/g, "%20");
    Object.assign(process.env, {
        TELEGRAM_BOT_TOKEN: "1:x", TELEGRAM_BOT_USERNAME: "my_bot", TELEGRAM_APP_NAME: "play", TELEGRAM_WEBHOOK_SECRET: "s",
    });
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { runDuePosts, postNow, plannedPosts } = await import("./posting");
    const { channelLeagueRepository: leagues } = await import("@/app/server/db/repositories/channelLeagueRepository");
    const { channelPostRepository } = await import("@/app/server/db/repositories/channelPostRepository");
    const { privateLeagueRepository: site } = await import("@/app/server/db/repositories/privateLeagueRepository");
    const { channelTableRepository: tables } = await import("@/app/server/db/repositories/channelTableRepository");

    const HOUR = 3_600_000;
    const SEASON = 20262027;
    /** Moscow time, the zone of the leagues: "24 12:00" is 24 December. */
    const msk = (at: string) => new Date(`2026-12-${at.replace(" ", "T")}:00+03:00`);
    const none = { sent: 0, nothing: 0, already: 0, refused: 0, unknown: 0, failed: 0 };

    let owner: string;
    let messages: { chatId: number; html: string; button: { text: string; url: string } }[];
    let logged: ReturnType<typeof spyOn<Console, "error">>;

    /** Records the messages. Takes a moment, so that parallel runs overlap. */
    const botThat = (answer: (chatId: number) => SendResult, may: "yes" | "no" | "unknown" = "yes"): BotApi => ({
        botId: 1,
        async sendPost(chatId, html, button) {
            messages.push({ chatId, html, button });
            await Bun.sleep(20);
            return answer(chatId);
        },
        reply: async () => {},
        canPost: async (_, userId) => (userId === 1 ? may : "yes"),
    });
    const bot = botThat(() => ({ kind: "sent", messageId: messages.length }));
    const refusing = botThat(() => ({ kind: "refused", gone: false, description: "Too Many Requests" }));
    const silent = botThat(() => ({ kind: "unknown" }));

    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany(); // first: bet slips of other suites hold matches
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addLeague = (data: Partial<Prisma.ChannelLeagueUncheckedCreateInput> = {}, tournaments?: TournamentCode[]) =>
        addChannelLeague(db, {
                ownerId: owner, code: "first", name: "Ice", mode: "ALL" as ChannelGameMode, timeZone: "Europe/Moscow",
                gamesTime: "12:00", resultsTime: "09:00", chatId: -1001, activeFrom: msk("20 00:00"), resultsFrom: msk("20 00:00"), ...data,
            }, tournaments);
    const addGame = (id: number, startsAt: Date, status: "TIMED" | "FINISHED" | "POSTPONED" = "TIMED") =>
        db.nhlGame.create({
            data: { id, season: SEASON, gameType: 2, week: 13, gameDate: startsAt, startsAt, status, homeTeamId: 1, awayTeamId: 2, syncedAt: startsAt },
        });
    const finish = (id: number, home = 3, away = 2) =>
        db.nhlGame.update({
            where: { id },
            data: { status: "FINISHED", homeScore: home, awayScore: away, homeScoreReg: home, awayScoreReg: away, lastPeriod: "REG" },
        });
    const get = async (id: string) => ({ ...(await db.channelLeague.findUniqueOrThrow({ where: { id } })), tournaments: ["NHL"] as TournamentCode[] });
    const posts = async () =>
        (await db.channelPost.findMany({ orderBy: [{ day: "asc" }, { kind: "asc" }, { part: "asc" }] }))
            .map((p) => [p.kind, p.day.toISOString().slice(8, 10), p.messageId, p.sentAt !== null]);
    const games = async () =>
        (await db.channelLeagueGame.findMany({ orderBy: { gameId: "asc" } }))
            .map((g) => [g.gameId, g.selectedAt !== null, g.day?.toISOString().slice(8, 10) ?? null, g.postedStart]);

    beforeEach(async () => {
        await wipe();
        messages = [];
        logged = spyOn(console, "error").mockImplementation(() => {});
        owner = (await db.user.create({ data: { username: "owner" } })).id;
        await db.nhlTeam.createMany({
            data: [[1, "BOS"], [2, "NYI"]].map(([id, abbrev]) => ({ id: Number(id), name: "T", shortName: "T", abbrev: String(abbrev), logoUrl: "x.svg" })),
        });
    });
    afterEach(() => logged.mockRestore());
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("posts once a day, however often it runs", async () => {
        await addLeague();
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("25 13:01")); // of the next post
        expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, sent: 1 });
        for (const at of ["24 12:08", "25 02:00", "25 11:59"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        expect(messages).toHaveLength(1);
        expect(messages[0]).toMatchObject({ chatId: -1001, button: { text: "Сделать прогноз", url: "https://t.me/my_bot/play?startapp=first" } });
        expect(messages[0].html).toContain("игры 25 декабря");
        expect(messages[0].html.match(/Бостон/g)).toHaveLength(1);
        expect(await posts()).toEqual([["GAMES", "24", 1, true]]);
        expect(await games()).toEqual([[1, false, "24", msk("25 03:00")]]);
        expect(await runDuePosts(bot, msk("25 12:00"))).toMatchObject({ sent: 1 });
    });

    test("two runs at the same time send one post", async () => {
        await addLeague();
        await addGame(1, msk("25 03:00"));
        const runs = await Promise.all(Array.from({ length: 4 }, () => runDuePosts(bot, msk("24 12:03"))));
        expect(messages).toHaveLength(1);
        expect(runs.reduce((sum, r) => sum + r.sent, 0)).toBe(1);
        await finish(1);
        await Promise.all(Array.from({ length: 4 }, () => runDuePosts(bot, msk("25 09:00"))));
        expect(messages).toHaveLength(2);
        expect(logged).not.toHaveBeenCalled();
    });

    test("post now and a scheduled run at the same time send one message", async () => {
        const league = await addLeague();
        await addGame(1, msk("25 03:00"));
        const [now, run] = await Promise.all([postNow(league, "2026-12-24", bot, msk("24 12:00")), runDuePosts(bot, msk("24 12:00"))]);
        expect(messages).toHaveLength(1);
        expect([now === "sent", run.sent === 1].filter(Boolean)).toHaveLength(1);
        expect(await posts()).toEqual([["GAMES", "24", 1, true]]);
    });

    test("a game goes into one post only when two slots claim it at once", async () => {
        const league = await addLeague();
        await addGame(1, msk("25 03:00"));
        // The same game is in the slot of the 24th with one time and of the 25th with the other.
        const outcomes = await Promise.all([
            postNow(league, "2026-12-24", bot, msk("24 12:00")),
            postNow({ ...league, gamesTime: "02:00" }, "2026-12-25", bot, msk("25 02:30")),
        ]);
        expect(outcomes.sort()).toEqual(["nothing", "sent"]);
        expect(messages).toHaveLength(1);
        expect(await posts()).toHaveLength(1);
    });

    test("a refusal is tried again, a timeout is not", async () => {
        await addLeague();
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("25 04:00"));
        await db.channelLeagueGame.create({ data: { leagueId: (await db.channelLeague.findFirstOrThrow()).id, tournament: "NHL", gameId: 2, selectedAt: msk("24 11:00") } });
        expect(await runDuePosts(refusing, msk("24 12:00"))).toEqual({ ...none, refused: 1 });
        expect(await posts()).toEqual([]);
        expect(await games()).toEqual([[2, true, null, null]]);
        expect((await db.channelLeague.findFirstOrThrow()).chatId).toBe(BigInt(-1001));

        expect(await runDuePosts(silent, msk("24 12:05"))).toEqual({ ...none, unknown: 1 });
        expect(await posts()).toEqual([["GAMES", "24", null, false]]);
        expect(await games()).toEqual([[1, false, "24", msk("25 03:00")], [2, true, "24", msk("25 04:00")]]);
        expect(await runDuePosts(bot, msk("24 12:10"))).toEqual({ ...none, nothing: 1 });
        expect(messages).toHaveLength(2);

        // The post may have arrived, so its results are posted.
        await finish(1);
        await finish(2);
        expect(await runDuePosts(refusing, msk("25 09:00"))).toEqual({ ...none, refused: 1 });
        expect(await posts()).toHaveLength(1);
        expect((await games()).map((g) => g[2])).toEqual(["24", "24"]);
        expect(await runDuePosts(silent, msk("25 09:05"))).toEqual({ ...none, unknown: 1 });
        expect(await runDuePosts(bot, msk("25 09:10"))).toEqual({ ...none, nothing: 1 });
    });

    test("after a refusal the bot asks for its own right, and only a clear no disconnects", async () => {
        const league = await addLeague();
        await addGame(1, msk("25 03:00"));
        const refused = { kind: "refused", gone: false, description: "Bad Request: not enough rights" } as const;
        for (const [may, chatId] of [["yes", BigInt(-1001)], ["unknown", BigInt(-1001)], ["no", null]] as const) {
            const asked = botThat(() => refused, may);
            expect(await runDuePosts(asked, msk("24 12:00"))).toEqual({ ...none, refused: 1 });
            expect((await get(league.id)).chatId).toBe(chatId);
            await db.channelLeague.update({ where: { id: league.id }, data: { chatId: -1001 } });
            expect(await postNow(await get(league.id), "2026-12-24", asked, msk("24 12:00"))).toBe("refused");
            expect((await get(league.id)).chatId).toBe(chatId);
            // Nothing is claimed: it is tried again, or sent after connecting again.
            expect([await posts(), await games()]).toEqual([[], []]);
        }
        expect(await runDuePosts(bot, msk("24 12:05"))).toEqual(none);
    });

    test("a sent post refreshes the title and the username of the channel", async () => {
        const league = await addLeague({ chatTitle: "Old", chatUsername: "old" });
        const channel = async () => {
            const { chatTitle, chatUsername } = await get(league.id);
            return [chatTitle, chatUsername];
        };
        const sendAnd = async (day: number, chat?: { title: string; username: string | null }) => {
            await addGame(day, msk(`${day + 1} 03:00`));
            const telling = botThat(() => ({ kind: "sent", messageId: 1, chat }));
            expect(await postNow(await get(league.id), `2026-12-${day}`, telling, msk(`${day} 12:00`))).toBe("sent");
            return channel();
        };
        expect(await sendAnd(24)).toEqual(["Old", "old"]);
        expect(await sendAnd(25, { title: "New", username: "new" })).toEqual(["New", "new"]);
        expect(await sendAnd(26, { title: "New", username: null })).toEqual(["New", null]);
        expect(await sendAnd(27, { title: "New", username: "again" })).toEqual(["New", "again"]);
        // Another channel was connected while the post was on its way.
        await addGame(28, msk("29 03:00"));
        const moving = botThat(() => ({ kind: "sent", messageId: 1, chat: { title: "Late", username: null } }));
        const sending = postNow(await get(league.id), "2026-12-28", moving, msk("28 12:00"));
        while (messages.length < 5) await Bun.sleep(1);
        await db.channelLeague.update({ where: { id: league.id }, data: { chatId: -1002 } });
        expect(await sending).toBe("sent");
        expect(await channel()).toEqual(["New", "again"]);
    });

    test("a post stays sent when the new name of the channel cannot be saved", async () => {
        await addLeague({ chatTitle: "Old" });
        await addGame(1, msk("25 03:00"));
        const rename = spyOn(leagues, "renameChannel").mockRejectedValue(new Error("no database"));
        try {
            const telling = botThat(() => ({ kind: "sent", messageId: 1, chat: { title: "New", username: null } }));
            expect(await runDuePosts(telling, msk("24 12:00"))).toEqual({ ...none, sent: 1 });
            expect(rename).toHaveBeenCalledTimes(1);
        } finally {
            rename.mockRestore();
        }
    });

    test("a channel that is gone disconnects the league, and others are still served", async () => {
        const gone = await addLeague({ createdAt: msk("24 10:00") }); // the leagues take turns in order of creation
        const second = await addLeague({ code: "second", chatId: -1002, createdAt: msk("24 10:01") });
        await addLeague({ code: "third", chatId: -1003, timeZone: "No/Such", createdAt: msk("24 10:02") });
        await addLeague({ code: "fourth", chatId: -1004, createdAt: msk("24 10:03") });
        await addGame(1, msk("25 03:00"));
        const answers = botThat((chatId) =>
            chatId === -1001 ? { kind: "refused", gone: true, description: "Forbidden" } : { kind: "sent", messageId: 5 });
        expect(await runDuePosts(answers, msk("24 12:00"))).toEqual({ ...none, sent: 2, refused: 1, failed: 1 });
        expect((await get(gone.id)).chatId).toBeNull();
        expect((await get(second.id)).chatId).toBe(BigInt(-1002));
        expect(messages.map((m) => m.chatId)).toEqual([-1001, -1002, -1004]);
        expect(await postNow(await get(gone.id), "2026-12-24", bot, msk("24 12:05"))).toBe("refused");
        expect(await plannedPosts(await get(gone.id), msk("24 12:05"))).toEqual({ scheduled: null, now: null });
        expect(messages).toHaveLength(3);
    });

    test("a channel that is gone gets no second request in the same run", async () => {
        await addLeague({ resultsTime: "12:00" });
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("26 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await finish(1);
        const gone = botThat(() => ({ kind: "refused", gone: true, description: "Forbidden" }));
        expect(await runDuePosts(gone, msk("25 12:00"))).toEqual({ ...none, refused: 1 });
        expect(messages).toHaveLength(2);
    });

    test("a league is read again just before its turn", async () => {
        await addLeague({ createdAt: msk("24 10:00") }); // the leagues take turns in order of creation
        const second = await addLeague({ code: "second", chatId: -1002, createdAt: msk("24 10:01") });
        await addLeague({ code: "third", chatId: -1003, createdAt: msk("24 10:02"), ownerId: (await db.user.create({ data: { username: "other" } })).id });
        await addGame(1, msk("25 03:00"));
        const slow: BotApi = {
            ...bot,
            async sendPost(...args) {
                await db.channelLeague.updateMany({ where: { id: second.id }, data: { chatId: -1022 } });
                await db.user.updateMany({ where: { username: "other" }, data: { isBanned: true } });
                return bot.sendPost(...args);
            },
        };
        expect(await runDuePosts(slow, msk("24 12:00"))).toEqual({ ...none, sent: 2 });
        expect(messages.map((m) => m.chatId)).toEqual([-1001, -1022]);
    });

    test("the claim is committed before the request to Telegram", async () => {
        await addLeague();
        await addGame(1, msk("25 03:00"));
        const seen: unknown[] = [];
        const looking: BotApi = {
            ...bot,
            async sendPost(...args) {
                seen.push(await posts(), await games()); // through a connection of its own
                return bot.sendPost(...args);
            },
        };
        await runDuePosts(looking, msk("24 12:00"));
        await finish(1);
        await runDuePosts(looking, msk("25 09:00"));
        const taken = [[1, false, "24", msk("25 03:00")]];
        expect(seen).toEqual([
            [["GAMES", "24", null, false]], taken,
            [["GAMES", "24", 1, true], ["RESULTS", "24", null, false]], taken,
        ]);
    });

    test("nothing is posted for a time that passed before connecting", async () => {
        const league = await addLeague({ activeFrom: msk("24 15:00") });
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("26 03:00"));
        expect(await runDuePosts(bot, msk("24 15:05"))).toEqual({ ...none, nothing: 1 });
        const plan = await plannedPosts(league, msk("24 15:05"));
        expect(plan.scheduled).toMatchObject({ at: msk("25 12:00"), games: [{ id: 2 }] });
        expect(plan.now).toMatchObject({ day: "2026-12-24", games: [{ id: 1 }] });
        expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 1 });
        expect((await games()).map((g) => g[0])).toEqual([2]);
    });

    test("a changed time does not post by surprise", async () => {
        const settings = { name: "Ice", mode: "ALL" as const, timeZone: "Europe/Moscow", gamesTime: "18:00", resultsTime: "09:00" };
        const league = await addLeague(settings);
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("26 03:00"));
        await leagues.saveSettings(league.id, owner, { ...settings, gamesTime: "12:00" }, msk("24 15:00"));
        expect(await runDuePosts(bot, msk("24 15:00"))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("24 18:00"))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 1 });
        expect(messages).toHaveLength(1);
    });

    test("post now replaces the scheduled post of that day", async () => {
        const league = await addLeague();
        await addGame(1, msk("27 03:00")); // in the slot of the 26th
        expect(await plannedPosts(league, msk("24 14:00"))).toMatchObject({
            scheduled: { at: msk("26 12:00"), games: [{ id: 1 }] }, now: { day: "2026-12-26", games: [{ id: 1 }] },
        });
        expect(await postNow(league, "2026-12-26", bot, msk("24 14:00"))).toBe("sent");
        expect(await posts()).toEqual([["GAMES", "26", 1, true]]);
        expect(await postNow(league, "2026-12-27", bot, msk("26 12:00"))).toBe("nothing");
        expect(await plannedPosts(league, msk("26 12:00"))).toEqual({ scheduled: null, now: null });
        await addGame(2, msk("27 04:00"));
        expect(await runDuePosts(bot, msk("26 12:00"))).toEqual({ ...none, nothing: 1 });
        expect(messages).toHaveLength(1);
        // Results wait for the games, not for the day the post was sent.
        await finish(1);
        expect(await runDuePosts(bot, msk("27 09:00"))).toEqual({ ...none, sent: 1 });
    });

    test("post now looks 7 days ahead", async () => {
        const league = await addLeague();
        const end = msk("24 12:00").getTime() + 8 * 24 * HOUR + HOUR;
        await addGame(1, new Date(end + 60_000));
        expect(await postNow(league, "2026-12-31", bot, msk("24 12:00"))).toBe("nothing");
        await addGame(2, new Date(end));
        expect(await postNow(league, "2026-12-31", bot, msk("24 12:00"))).toBe("sent");
        expect((await games()).map((g) => g[0])).toEqual([2]);
    });

    test("a day that the zone skips gets no post", async () => {
        // Samoa had no 30 December 2011.
        const league = await addLeague({ timeZone: "Pacific/Apia", activeFrom: new Date("2011-12-01") });
        await db.channelPost.create({ data: { leagueId: league.id, kind: "GAMES", day: new Date("2011-12-29") } });
        // Its slot is empty, but not with the extra hour: only the first game would be planned.
        await addGame(1, new Date("2011-12-30T22:30:00Z"));
        await addGame(2, new Date("2011-12-31T03:00:00Z"));
        expect((await plannedPosts(league, new Date("2011-12-29T23:00:00Z"))).scheduled).toMatchObject({
            at: new Date("2011-12-30T22:00:00Z"), games: [{ id: 1 }, { id: 2 }],
        });
    });

    test("a second click on post now sends nothing, also when the next day has games", async () => {
        const day = "2026-12-24";
        const click = async (league: ChannelLeague) => postNow(league, day, bot, msk("24 14:00"));
        for (const [code, nextDayGame] of [["alone", false], ["more", true]] as const) {
            await db.nhlGame.deleteMany();
            await addGame(1, msk("25 03:00"));
            if (nextDayGame) await addGame(2, msk("26 03:00"));
            for (const parallel of [false, true]) {
                messages = [];
                const league = await addLeague({ code: `${code}${parallel}`, chatId: null });
                league.chatId = BigInt(-1001);
                const outcomes = parallel ? await Promise.all([click(league), click(league)]) : [await click(league), await click(league)];
                expect(outcomes.sort()).toEqual(["already", "sent"]);
                expect(messages).toHaveLength(1);
            }
        }
    });

    test("selected games only; nothing ticked → nothing", async () => {
        const league = await addLeague({ mode: "SELECTED" });
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("25 04:00"));
        expect(await runDuePosts(bot, msk("24 12:00"))).toEqual({ ...none, nothing: 1 });
        expect(await plannedPosts(league, msk("24 12:00"))).toEqual({ scheduled: null, now: null });
        await leagues.selectGames(league.id, owner, [2], msk("24 11:00"));
        expect(await runDuePosts(bot, msk("24 12:05"))).toEqual({ ...none, sent: 1 });
        expect(await games()).toEqual([[2, true, "24", msk("25 04:00")]]);
    });

    test("a tick made after the time of the post waits for post now", async () => {
        const league = await addLeague({ mode: "SELECTED" });
        for (const [id, at] of [[1, "25 03:00"], [2, "25 04:00"], [3, "26 03:00"]] as const) await addGame(id, msk(at));
        await leagues.selectGames(league.id, owner, [1, 3], msk("24 12:01"));
        expect(await runDuePosts(bot, msk("24 12:05"))).toEqual({ ...none, nothing: 1 });
        await leagues.selectGames(league.id, owner, [1, 2, 3], msk("24 12:06"));
        expect(await plannedPosts(league, msk("24 12:07"))).toMatchObject({
            scheduled: { at: msk("25 12:00"), games: [{ id: 3 }] }, now: { day: "2026-12-24", games: [{ id: 1 }, { id: 2 }] },
        });
        expect(await postNow(league, "2026-12-24", bot, msk("24 12:07"))).toBe("sent");
        expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 1 });
        expect((await games()).map((g) => [g[0], g[2]])).toEqual([[1, "24"], [2, "24"], [3, "25"]]);
    });

    test("switching to all games does not post by surprise", async () => {
        const settings = { name: "Ice", mode: "SELECTED" as const, timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
        const league = await addLeague(settings);
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("26 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await leagues.saveSettings(league.id, owner, { ...settings, mode: "ALL" }, msk("24 15:00"));
        expect(await runDuePosts(bot, msk("24 15:05"))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 1 });
        expect((await games()).map((g) => g[0])).toEqual([2]);
    });

    test("post now covers the games that a later time leaves out", async () => {
        const settings = { name: "Ice", mode: "ALL" as const, timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
        const league = await addLeague(settings);
        await addGame(1, msk("25 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await leagues.saveSettings(league.id, owner, { ...settings, gamesTime: "23:00" }, msk("24 13:00"));
        await addGame(2, msk("25 21:00"));
        const moved = await get(league.id);
        expect(await plannedPosts(moved, msk("24 13:00"))).toMatchObject({ scheduled: null, now: { day: "2026-12-24", games: [{ id: 2 }] } });
        expect(await postNow(moved, "2026-12-24", bot, msk("24 13:00"))).toBe("sent");
        expect(await postNow(moved, "2026-12-24", bot, msk("24 13:01"))).toBe("already");
        expect(messages).toHaveLength(2);
    });

    test("post now does not send games that the page did not show", async () => {
        const league = await addLeague();
        await addGame(1, msk("27 03:00"));
        const shown = (await plannedPosts(league, msk("24 11:00"))).now!;
        expect(shown.day).toBe("2026-12-26");
        await addGame(2, msk("25 03:00")); // the page is still open
        expect(await postNow(league, shown.day, bot, msk("24 13:00"))).toBe("changed");
        expect(messages).toHaveLength(0);
    });

    test("post now for a late game leaves the scheduled post of the next day alone", async () => {
        const league = await addLeague({ mode: "SELECTED" });
        for (const [id, at] of [[1, "25 03:00"], [2, "25 04:00"], [3, "26 03:00"]] as const) await addGame(id, msk(at));
        await leagues.selectGames(league.id, owner, [1], msk("24 11:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await leagues.selectGames(league.id, owner, [2], msk("24 13:00"));
        expect((await plannedPosts(league, msk("24 13:00"))).now).toMatchObject({ day: "2026-12-24", games: [{ id: 2 }] });
        // Two clicks at once and a run of the timer: still one more message.
        const clicks = await Promise.all([1, 2].map(() => postNow(league, "2026-12-24", bot, msk("24 13:00"))));
        expect(clicks.sort()).toEqual(["already", "sent"]);
        expect(await postNow(league, "2026-12-24", bot, msk("24 13:01"))).toBe("already");
        expect(await runDuePosts(bot, msk("24 13:05"))).toEqual({ ...none, nothing: 1 });
        expect(messages).toHaveLength(2);
        await leagues.selectGames(league.id, owner, [3], msk("25 10:00"));
        await finish(1);
        // One results post for both parts, after the later game.
        expect(await runDuePosts(bot, msk("25 10:00"))).toEqual({ ...none, nothing: 1 });
        await finish(2, 5, 1);
        expect(await runDuePosts(bot, msk("25 10:05"))).toEqual({ ...none, sent: 1 });
        expect(messages[2].html).toContain("<b>3:2</b>");
        expect(messages[2].html).toContain("<b>5:1</b>");
        expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 1 });
        expect(await posts()).toEqual([
            ["GAMES", "24", 1, true], ["GAMES", "24", 2, true], ["RESULTS", "24", 3, true], ["GAMES", "25", 4, true],
        ]);
    });

    test("a claim decides about the parts itself: what was read before it can be old", async () => {
        const league = await addLeague();
        for (const id of [1, 2, 3]) await addGame(id, msk("25 03:00"));
        const [first, second, third] = await channelPostRepository.openMatches(league, msk("24 12:00"), msk("25 12:00"));
        const claim = async ({ match }: typeof first, more: boolean) => {
            const got = await channelPostRepository.claimMatches(league, "2026-12-24", [match], more);
            return typeof got === "string" ? got : got.part;
        };
        expect((await Promise.all([claim(first, true), claim(second, true)])).sort()).toEqual([0, 1]);
        expect(await claim(third, false)).toBe("already");
        expect(await claim(third, true)).toBe(2);
        expect(await claim(third, true)).toBe("already");
    });

    test("a refused second part leaves the first one untouched", async () => {
        const league = await addLeague();
        await addGame(1, msk("25 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await addGame(2, msk("25 04:00"));
        const before = [await posts(), await games()];
        expect(await postNow(league, "2026-12-24", refusing, msk("24 13:00"))).toBe("refused");
        expect([await posts(), await games()]).toEqual(before);
        expect(await runDuePosts(bot, msk("24 13:05"))).toEqual({ ...none, nothing: 1 });
        expect(await postNow(league, "2026-12-24", bot, msk("24 13:05"))).toBe("sent");
        expect((await db.channelPost.findMany({ orderBy: { part: "asc" } })).map((p) => [p.part, p.messageId])).toEqual([[0, 1], [1, 3]]);
        // Refused results of a day with two parts are tried once in a run.
        await finish(1);
        await finish(2);
        expect(await runDuePosts(refusing, msk("25 09:00"))).toEqual({ ...none, refused: 1 });
        expect((await games()).map((g) => g[2])).toEqual(["24", "24"]);
    });

    test("a change of the games time or the mode does not delay waiting results", async () => {
        const settings = { name: "Ice", mode: "ALL" as const, timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
        const league = await addLeague(settings);
        await addGame(1, msk("25 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await leagues.saveSettings(league.id, owner, { ...settings, gamesTime: "13:00", mode: "SELECTED" }, msk("25 09:30"));
        await finish(1);
        expect(await runDuePosts(bot, msk("25 10:00"))).toEqual({ ...none, sent: 1 });
    });

    test("a tick that vanishes between reading and claiming does not lose the game", async () => {
        const league = await addLeague({ mode: "SELECTED" });
        await addGame(1, msk("25 03:00"));
        await leagues.selectGames(league.id, owner, [1], msk("24 11:00"));
        let run!: Promise<unknown>;
        await db.$transaction(async (tx) => {
            await tx.channelLeagueGame.deleteMany();
            run = runDuePosts(bot, msk("24 12:00"));
            // It has read the tick and waits for this transaction with its claim.
            while (!(await db.$queryRaw<unknown[]>`
                SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`).length) await Bun.sleep(10);
        });
        expect(await run).toEqual({ ...none, sent: 1 });
        expect(messages[0].html.match(/Бостон/g)).toHaveLength(1);
        expect(await games()).toEqual([[1, false, "24", msk("25 03:00")]]);
    });

    test("a started or already posted game is not posted", async () => {
        const league = await addLeague();
        await addGame(1, msk("24 12:03"));
        await addGame(2, msk("25 03:00"), "POSTPONED");
        await addGame(3, msk("25 04:00"));
        await db.channelLeagueGame.create({ data: { leagueId: league.id, tournament: "NHL", gameId: 3, day: new Date("2026-12-23"), postedStart: msk("24 11:00") } });
        expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, nothing: 1 });
        expect(await posts()).toEqual([]);
        await addGame(4, msk("25 05:00"));
        expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, sent: 1 });
        expect((await games()).map((g) => [g[0], g[2]])).toEqual([[3, "23"], [4, "24"]]);
    });

    test("a game up to an hour after the next post is in this one, each game once", async () => {
        // 12:00 in Vladivostok is 21:00 in New York, a usual start.
        const vlad = (at: string) => new Date(`2026-12-${at.replace(" ", "T")}:00+10:00`);
        for (const late of ["12:00", "12:04"]) {
            await db.nhlGame.deleteMany();
            await db.channelLeague.deleteMany();
            const league = await addLeague({ timeZone: "Asia/Vladivostok" });
            await addGame(1, vlad("25 12:00"));
            await addGame(2, vlad("25 12:04"));
            await addGame(3, vlad("25 13:00"));
            await addGame(4, vlad("25 13:01"));
            expect(await plannedPosts(league, vlad("24 11:00"))).toMatchObject({
                scheduled: { at: vlad("24 12:00"), games: [{ id: 1 }, { id: 2 }, { id: 3 }] },
            });
            for (const day of [24, 25, 26]) {
                await runDuePosts(bot, vlad(`${day} ${late}`));
                await runDuePosts(bot, vlad(`${day} 12:09`));
            }
            expect((await games()).map((g) => [g[0], g[2]])).toEqual([[1, "24"], [2, "24"], [3, "24"], [4, "25"]]);
            expect((await posts()).map((p) => [p[0], p[1]])).toEqual([["GAMES", "24"], ["GAMES", "25"]]);
        }
        expect(messages).toHaveLength(4);
    });

    test("results wait for the last game, at most 6 hours", async () => {
        const league = await addLeague();
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("25 06:00"));
        await runDuePosts(bot, msk("24 12:00"));
        const ann = (await db.user.create({ data: { username: "ann" } })).id;
        const bob = (await db.user.create({ data: { username: "bob" } })).id;
        await tables.join(league.id, ann, "@ann");
        await tables.join(league.id, bob, "@bob");
        await db.nhlPrediction.create({ data: { userId: ann, gameId: 1, homeScore: 3, awayScore: 2, pointsAwarded: 3, pointsRule: "exact" } });
        await finish(1);
        for (const at of ["25 08:59", "25 09:00", "25 11:59"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("25 15:00"))).toEqual({ ...none, sent: 1 });
        const { html, button } = messages[1];
        expect(button).toEqual({ text: "Вся таблица", url: "https://t.me/my_bot/play?startapp=first_t" });
        expect(html).toContain("<b>3:2</b>");
        expect(html).toContain("ещё не закончен");
        expect(html).toContain("Лучшие: @ann +3\n");
        expect(html).toContain("1. @ann 3\n2. @bob 0");
        expect(html).toContain("Играют: 2");
        expect(await runDuePosts(bot, msk("25 15:05"))).toEqual({ ...none, nothing: 1 });
        expect(await posts()).toEqual([["GAMES", "24", 1, true], ["RESULTS", "24", 2, true]]);
    });

    test("results wait until the points are awarded, at most 6 hours", async () => {
        const league = await addLeague();
        const ann = (await db.user.create({ data: { username: "ann" } })).id;
        await tables.join(league.id, ann, "@ann");
        for (const [day, awarded] of [[24, true], [25, false]] as const) {
            await addGame(day, msk(`${day + 1} 03:00`));
            await runDuePosts(bot, msk(`${day} 12:00`));
            await db.nhlPrediction.create({ data: { userId: ann, gameId: day, homeScore: 3, awayScore: 2 } });
            await finish(day);
            messages = [];
            expect(await runDuePosts(bot, msk(`${day + 1} 09:00`))).toEqual({ ...none, nothing: 1 });
            if (awarded) {
                await db.nhlPrediction.updateMany({ data: { pointsAwarded: 3, pointsRule: "exact" } });
                expect(await runDuePosts(bot, msk(`${day + 1} 09:05`))).toEqual({ ...none, sent: 1 });
                expect(messages[0].html).toContain("1. @ann 3");
            } else {
                expect(await runDuePosts(bot, msk(`${day + 1} 14:59`))).toMatchObject({ sent: 0 });
                expect(await runDuePosts(bot, msk(`${day + 1} 15:00`))).toMatchObject({ sent: 1 });
                expect(messages[0].html).toContain("<b>3:2</b>");
            }
        }
    });

    test("results go before the games when both are due", async () => {
        await addLeague({ resultsTime: "12:00" });
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("26 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await db.nhlGame.update({
            where: { id: 1 },
            data: { status: "FINISHED", homeScore: 4, awayScore: 3, homeScoreReg: 3, awayScoreReg: 3, lastPeriod: "OT" },
        });
        expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 2 });
        expect(messages[1].html).toContain("<b>3:3</b> (4:3 ОТ)");
        expect(messages[2].html).toContain("игры 26 декабря");
    });

    test("a game moved by a month does not hold back the results", async () => {
        await addLeague();
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("25 04:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await finish(1);
        await db.nhlGame.update({ where: { id: 2 }, data: { startsAt: new Date(msk("25 04:00").getTime() + 30 * 24 * HOUR) } });
        expect(await runDuePosts(bot, msk("25 09:00"))).toEqual({ ...none, sent: 1 });
        expect(messages[1].html).toContain("итоги 25 декабря</b>");
        expect(messages[1].html).toContain("перенесён");
    });

    test("an earlier results time sends nothing at once, but the next day", async () => {
        const settings = { name: "Ice", mode: "ALL" as const, timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "21:00" };
        const league = await addLeague(settings);
        await addGame(1, msk("25 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await finish(1);
        await leagues.saveSettings(league.id, owner, { ...settings, resultsTime: "09:00" }, msk("25 15:00"));
        for (const at of ["25 15:00", "25 21:00", "26 08:59"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("26 09:00"))).toEqual({ ...none, sent: 1 });
        expect(await runDuePosts(bot, msk("26 09:05"))).toEqual({ ...none, nothing: 1 });
        expect(messages).toHaveLength(2);
    });

    test("after connecting again, results come at the next results time, and old ones never", async () => {
        const league = await addLeague();
        await addGame(1, msk("25 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        await finish(1);
        const connect = (at: string) => db.channelLeague.update({ where: { id: league.id }, data: { activeFrom: msk(at), resultsFrom: msk(at) } });
        await connect("28 09:00");
        for (const at of ["28 09:00", "29 09:00"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        await connect("25 12:00");
        for (const at of ["25 12:00", "26 08:59"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("26 09:00"))).toEqual({ ...none, sent: 1 });
        expect(messages).toHaveLength(2);
    });

    test("the 6 hours of waiting start at the results time after connecting again", async () => {
        await addLeague({ resultsFrom: msk("25 12:00") });
        await addGame(1, msk("25 03:00"));
        await addGame(2, msk("25 04:00"));
        const { id: leagueId } = await db.channelLeague.findFirstOrThrow();
        await db.channelPost.create({ data: { leagueId, kind: "GAMES", day: new Date("2026-12-24") } });
        await db.channelLeagueGame.createMany({
            data: [1, 2].map((gameId) => ({ leagueId, tournament: "NHL", gameId, day: new Date("2026-12-24"), postedStart: msk("25 04:00") })),
        });
        await finish(1);
        for (const at of ["25 15:00", "26 14:59"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        expect(await runDuePosts(bot, msk("26 15:00"))).toEqual({ ...none, sent: 1 });
    });

    test("nothing finished at all → no results post", async () => {
        await addLeague();
        await addGame(1, msk("25 03:00"));
        await runDuePosts(bot, msk("24 12:00"));
        for (const at of ["25 09:00", "25 15:00", "26 09:00"]) expect(await runDuePosts(bot, msk(at))).toEqual({ ...none, nothing: 1 });
        expect(messages).toHaveLength(1);
    });

    describe("matches of any tournament", () => {
        const seasons: Record<number, string> = {};
        beforeEach(async () => {
            for (const id of [2021, 2001]) {
                await db.competition.create({ data: { id, code: `C${id}`, name: `C${id}`, type: "LEAGUE" } });
                seasons[id] = (await db.season.create({ data: { competitionId: id, year: 2026 } })).id;
                await db.competition.update({ where: { id }, data: { activeSeasonId: seasons[id] } });
            }
            await db.team.createMany({ data: [{ id: 1, name: "Arsenal FC", shortName: "Arsenal", tla: "ARS" }, { id: 2, name: "Chelsea FC", shortName: "Chelsea", tla: "CHI" }] });
        });
        const addMatch = (id: number, startsAt: Date, competitionId = 2021) =>
            db.match.create({ data: { id, competitionId, seasonId: seasons[competitionId], homeTeamId: 1, awayTeamId: 2, utcDate: startsAt, status: "TIMED" } });

        test("a football league posts its matches, then their results and the table", async () => {
            const league = await addLeague({}, ["PL"]);
            await addMatch(537, msk("24 18:00"));
            await addMatch(538, msk("24 19:00"), 2001); // of a tournament the league does not have
            await addGame(1, msk("25 03:00"));
            expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, sent: 1 });
            expect(messages[0].html).toBe(`⚽ <b>АПЛ · игры 24 декабря</b>

18:00  Arsenal – Chelsea

Время: Москва. Считаем счёт основного времени.`);
            const ann = (await db.user.create({ data: { username: "ann" } })).id;
            await tables.join(league.id, ann, "@ann");
            await db.userPrediction.create({ data: { userId: ann, matchId: 537, homeScore: 2, awayScore: 1 } });
            await db.match.update({ where: { id: 537 }, data: { status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1, homeScoreReg: 2, awayScoreReg: 1 } });
            // The points are not awarded yet.
            expect(await runDuePosts(bot, msk("25 09:00"))).toEqual({ ...none, nothing: 1 });
            await db.userPrediction.updateMany({ data: { pointsAwarded: 3, pointsRule: "exact" } });
            expect(await runDuePosts(bot, msk("25 09:05"))).toEqual({ ...none, sent: 1 });
            expect(messages[1].html).toBe(`⚽ <b>АПЛ · итоги 24 декабря</b>

Arsenal – Chelsea <b>2:1</b>

Лучшие: @ann +3

🏆 <b>Таблица</b>
1. @ann 3

Играют: 1`);
        });

        test("the results post counts by the rules of its league", async () => {
            const league = await addLeague({}, ["PL"]);
            await db.privateLeague.update({ where: { id: league.id }, data: { scoring: { module: "own", exact: 10, goalDiff: 5, outcome: 0 } } });
            await addMatch(537, msk("24 18:00"));
            await runDuePosts(bot, msk("24 12:03"));
            const ann = (await db.user.create({ data: { username: "ann" } })).id;
            await tables.join(league.id, ann, "@ann");
            await db.userPrediction.create({ data: { userId: ann, matchId: 537, homeScore: 2, awayScore: 1, pointsAwarded: 3, pointsRule: "exact" } });
            await db.match.update({ where: { id: 537 }, data: { status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1, homeScoreReg: 2, awayScoreReg: 1 } });
            expect(await runDuePosts(bot, msk("25 09:05"))).toEqual({ ...none, sent: 1 });
            expect(messages[1].html).toContain("Лучшие: @ann +10");
            expect(messages[1].html).toContain("1. @ann 10");
        });

        test("one post for all tournaments of the league, each match goes out once", async () => {
            await addLeague({}, ["PL", "CL", "NHL"]);
            await addMatch(537, msk("24 18:00"));
            await addMatch(538, msk("24 22:00"), 2001);
            await addGame(1, msk("25 03:00"));
            expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, sent: 1 });
            expect(await runDuePosts(bot, msk("24 12:08"))).toEqual({ ...none, nothing: 1 });
            expect(messages[0].html).toBe(`🎯 <b>Прогнозы · ночь с 24 на 25 декабря</b>

⚽ <b>АПЛ</b>
18:00  Arsenal – Chelsea

⚽ <b>Лига чемпионов</b>
22:00  Arsenal – Chelsea

🏒 <b>НХЛ</b>
03:00  Бостон – Айлендерс

Время: Москва. Считаем счёт основного времени.`);
            expect((await db.channelLeagueGame.findMany({ orderBy: { gameId: "asc" } })).map((g) => [g.tournament, g.gameId, g.postedStart]))
                .toEqual([["NHL", 1, msk("25 03:00")], ["PL", 537, msk("24 18:00")], ["CL", 538, msk("24 22:00")]]);
        });

        test("a refused post gives the matches of every tournament back", async () => {
            await addLeague({}, ["PL", "NHL"]);
            await addMatch(537, msk("24 18:00"));
            await addGame(1, msk("25 03:00"));
            expect(await runDuePosts(refusing, msk("24 12:03"))).toEqual({ ...none, refused: 1 });
            expect(await games()).toEqual([]);
        });

        test("ticked matches only, of football too", async () => {
            const league = await addLeague({ mode: "SELECTED" }, ["PL", "NHL"]);
            for (const id of [537, 538]) await addMatch(id, msk("24 18:00"));
            await addGame(1, msk("25 03:00"));
            expect(await leagues.selectGames(league.id, owner, [-538, 1, -999], msk("24 11:00"))).toBe(true);
            expect(await runDuePosts(bot, msk("24 12:00"))).toEqual({ ...none, sent: 1 });
            expect((await db.channelLeagueGame.findMany({ orderBy: { gameId: "asc" } })).map((g) => [g.tournament, g.gameId])).toEqual([["NHL", 1], ["PL", 538]]);
        });

        test("a football match and an NHL game with the same id are both ticked and posted", async () => {
            const league = await addLeague({ mode: "SELECTED" }, ["PL", "NHL"]);
            await addMatch(1, msk("24 18:00"));
            await addGame(1, msk("25 03:00"));
            expect(await leagues.selectGames(league.id, owner, [-1, 1], msk("24 11:00"))).toBe(true);
            expect(await runDuePosts(bot, msk("24 12:00"))).toEqual({ ...none, sent: 1 });
            expect((await db.channelLeagueGame.findMany({ orderBy: { tournament: "asc" } })).map((g) => [g.tournament, g.gameId, g.day !== null])).toEqual([["NHL", 1, true], ["PL", 1, true]]);
        });

        test("new tournaments do not post by surprise after the time of a post", async () => {
            const league = await addLeague();
            await addMatch(537, msk("24 18:00"));
            await addMatch(538, msk("25 18:00"));
            expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, nothing: 1 });
            expect(await site.setTournaments(league.id, owner, ["PL", "NHL"], msk("24 13:00"))).toBe(true);
            expect(await runDuePosts(bot, msk("24 13:05"))).toEqual({ ...none, nothing: 1 });
            expect(await runDuePosts(bot, msk("25 12:00"))).toEqual({ ...none, sent: 1 });
            expect(messages[0].html).toContain("АПЛ · игры 25 декабря");
        });

        test("saving the same tournaments does not lose the post that is due", async () => {
            const league = await addLeague({}, ["PL", "NHL"]);
            await addMatch(537, msk("24 18:00"));
            expect(await site.setTournaments(league.id, owner, ["NHL", "PL"], msk("24 12:01"))).toBe(true);
            expect(await runDuePosts(bot, msk("24 12:03"))).toEqual({ ...none, sent: 1 });
        });
    });
});
