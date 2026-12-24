import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { ChannelLeague } from "@prisma/client";

let session: unknown;
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
const refreshed = mock(() => {});
mock.module("next/cache", () => ({ revalidatePath: refreshed }));
// Spies and not module mocks: the database tests in the same run need the real ones.
const { channelLeagueRepository: leagues } = await import("@/app/server/db/repositories/channelLeagueRepository");
const { channelTableRepository: tables } = await import("@/app/server/db/repositories/channelTableRepository");
const { privateLeagueRepository: site } = await import("@/app/server/db/repositories/privateLeagueRepository");
const storage = await import("@/app/server/services/pictureStorage");
const { keptTable } = await import("@/app/server/services/tableCache");
const posting = await import("@/app/server/services/channelPosting");
const actions = await import("./channelLeagues");

const ID = "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11";
const PLAYER = "7a2d2d2f-8a57-4a39-9a55-0d6d2c3c1a22";
const valid = { name: "  Ice   night ", mode: "ALL", timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
const settings = { ...valid, name: "Ice night" };
const league = { id: ID, ...settings } as ChannelLeague;

const spies = {
    create: spyOn(leagues, "create"),
    find: spyOn(leagues, "findForOwner"),
    save: spyOn(leagues, "saveSettings"),
    select: spyOn(leagues, "selectGames"),
    remove: spyOn(site, "delete"),
    code: spyOn(leagues, "newConnectCode"),
    hide: spyOn(tables, "setHidden"),
    post: spyOn(posting, "postNow"),
    promo: spyOn(site, "setPromoLink"),
};
const pictures = spyOn(storage, "removePicture");
const logged = spyOn(console, "error");
const expectNoChange = () => Object.values(spies).forEach((spy) => expect(spy).not.toHaveBeenCalled());

const form = (over: object = {}) => {
    const data = new FormData();
    Object.entries({ ...valid, ...over }).forEach(([k, v]) => data.set(k, v));
    return data;
};
/** Every action, with arguments that would work for the owner. */
const calls = {
    create: () => actions.createChannelLeague({}, form()),
    save: (id: string = ID) => actions.saveChannelSettings(id, {}, form()),
    mode: (id: string = ID) => actions.setChannelMode(id, "SELECTED"),
    select: (id: string = ID) => actions.selectChannelGames(id, [2026020602]),
    connect: (id: string = ID) => actions.connectChannel(id),
    post: (id: string = ID) => actions.postChannelNow(id, "2026-12-26"),
    hide: (id: string = ID) => actions.setChannelPlayerHidden(id, PLAYER, true),
    remove: (id: string = ID) => actions.deleteChannelLeague(id),
    promo: (id: string = ID) => actions.setPromoLink(id, "example.com"),
};
const { create: _, ...ofLeague } = calls;

const ENV = { TELEGRAM_BOT_TOKEN: "1:x", TELEGRAM_BOT_USERNAME: "my_bot", TELEGRAM_APP_NAME: "play", TELEGRAM_WEBHOOK_SECRET: "s" };
const oldEnv = Object.fromEntries(Object.keys(ENV).map((key) => [key, process.env[key]]));
let user = 0;

beforeEach(() => {
    Object.assign(process.env, ENV);
    // Another player each time: the limits are counted per player.
    session = { isLoggedIn: true, user: { userId: `u${++user}` } };
    Object.values(spies).forEach((spy) => spy.mockReset());
    refreshed.mockClear();
    pictures.mockReset().mockResolvedValue(undefined);
    logged.mockReset().mockImplementation(() => {});
    spies.create.mockResolvedValue({ id: ID });
    spies.find.mockResolvedValue(league);
    spies.save.mockResolvedValue(true);
    spies.select.mockResolvedValue(true);
    spies.remove.mockResolvedValue(["a.webp"]);
    spies.code.mockResolvedValue("abcdefghij");
    spies.hide.mockResolvedValue(true);
    spies.post.mockResolvedValue("sent");
});

afterAll(() => {
    [...Object.values(spies), pictures, logged].forEach((spy) => spy.mockRestore());
    for (const [key, value] of Object.entries(oldEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
});

describe.each(Object.entries(calls))("%s", (_name, call) => {
    test("signed out, or without a username: a message and no change", async () => {
        for (session of [{ isLoggedIn: false }, { isLoggedIn: true, needsUsername: true, user: { userId: "u" } }]) {
            expect(await call()).toMatchObject({ message: "signedOut" });
        }
        expectNoChange();
    });

    test("the feature is off: a message and no change", async () => {
        delete process.env.TELEGRAM_BOT_TOKEN;
        expect(await call()).toMatchObject({ message: "notAllowed" });
        expectNoChange();
    });

    test("a failure of the database is not shown", async () => {
        Object.values(spies).forEach((spy) => spy.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1")));
        expect(await call()).toMatchObject({ message: "failed" });
    });
});

describe.each(Object.entries(ofLeague))("%s: a league", (_name, call) => {
    test("of another owner: a message", async () => {
        spies.find.mockResolvedValue(null);
        spies.code.mockResolvedValue(null);
        for (const spy of [spies.save, spies.select, spies.hide]) spy.mockResolvedValue(false);
        spies.remove.mockResolvedValue(null);
        expect(await call()).toMatchObject({ message: "notAllowed" });
        expect(spies.post).not.toHaveBeenCalled();
    });

    test("with a bad id: the same message, and the database is not asked", async () => {
        expect(await call("1 OR 1=1")).toMatchObject({ message: "notAllowed" });
        expectNoChange();
    });
});

describe("settings", () => {
    const bad: [string, object][] = [
        ["name", { name: " a " }], ["name", { name: "x".repeat(41) }], ["name", { name: "!!!" }],
        ["timeZone", { timeZone: "Mars/Base" }], ["timeZone", { timeZone: "" }], ["timeZone", { timeZone: "+03:00" }], ["timeZone", { timeZone: "-05:00" }],
        ["gamesTime", { gamesTime: "24:00" }], ["gamesTime", { gamesTime: "9:00" }], ["gamesTime", { gamesTime: "12:00:30" }],
        ["resultsTime", { resultsTime: "" }], ["resultsTime", { resultsTime: "12:60" }],
        ["mode", { mode: "SOME" }],
    ];
    test.each(bad)("a bad %s is named, and nothing changes: %p", async (field, over) => {
        for (const result of [await actions.createChannelLeague({}, form(over)), await actions.saveChannelSettings(ID, {}, form(over))]) {
            expect(Object.keys(result.errors ?? {})).toEqual([field]);
        }
        expectNoChange();
    });

    test("a new league opens its page", async () => {
        await expect(calls.create()).rejects.toMatchObject({ digest: expect.stringContaining(`/channels/${ID};`) });
        expect(spies.create).toHaveBeenCalledWith(`u${user}`, settings as never);
    });

    test("too many leagues: a message", async () => {
        for (const reason of ["tooMany", "tooManyLeagues"] as const) {
            spies.create.mockResolvedValue(reason);
            expect(await calls.create()).toEqual({ message: reason });
        }
    });

    test("the owner saves", async () => {
        expect(await calls.save()).toEqual({ saved: true });
        expect(spies.save).toHaveBeenCalledWith(ID, `u${user}`, settings as never, expect.any(Date));
    });
});

describe("the way games are chosen", () => {
    test("changes alone, the other settings stay", async () => {
        expect(await calls.mode()).toBeNull();
        expect(spies.save).toHaveBeenCalledWith(ID, `u${user}`, expect.objectContaining({ ...settings, mode: "SELECTED" }), expect.any(Date));
        expect(refreshed).toHaveBeenCalled();
    });

    test("an unknown one is refused", async () => {
        expect(await actions.setChannelMode(ID, "SOME" as never)).toEqual({ message: "notAllowed" });
        expectNoChange();
    });
});

test.each([[["1"]], [[1.5]], [[-1]], [[3e9]], ["1"], [Array(201).fill(1)]])("ticks %p are refused", async (ids) => {
    expect(await actions.selectChannelGames(ID, ids as number[])).toEqual({ message: "notAllowed" });
    expectNoChange();
});

test("ticks, players and the league change for the owner only", async () => {
    expect(await calls.select()).toBeNull();
    expect(spies.select).toHaveBeenCalledWith(ID, `u${user}`, [2026020602], expect.any(Date));
    expect(await calls.hide()).toBeNull();
    expect(spies.hide).toHaveBeenCalledWith(ID, `u${user}`, PLAYER, true);
    await expect(calls.remove()).rejects.toMatchObject({ digest: expect.stringContaining("/channels;") });
    expect(spies.remove).toHaveBeenCalledWith(ID, `u${user}`);
    expect(pictures.mock.calls.map(([key]) => key)).toEqual(["a.webp"]);
});

test("the link of the advertising banner is checked, and an empty one takes it off", async () => {
    spies.promo.mockResolvedValue(true);
    expect(await actions.setPromoLink(ID, "javascript:alert(1)")).toEqual({ message: "promoLink" });
    expectNoChange();
    expect(await actions.setPromoLink(ID, " example.com ")).toBeNull();
    expect(await actions.setPromoLink(ID, " ")).toBeNull();
    expect(spies.promo.mock.calls.map((call) => call[2])).toEqual(["https://example.com/", null]);
});

test("a hidden player is gone from the mini app at once", async () => {
    const now = new Date();
    const load = mock(async () => ({ rows: [], players: 0 }));
    const open = () => keptTable(ID, "season", now, load);
    await open();
    spies.hide.mockResolvedValue(false);
    await calls.hide();
    await open();
    expect(load).toHaveBeenCalledTimes(1);
    spies.hide.mockResolvedValue(true);
    await calls.hide();
    await open();
    expect(load).toHaveBeenCalledTimes(2);
});

test("a bad player is refused", async () => {
    expect(await actions.setChannelPlayerHidden(ID, "x", true)).toEqual({ message: "notAllowed" });
    expect(await actions.setChannelPlayerHidden(ID, PLAYER, "yes" as never)).toEqual({ message: "notAllowed" });
    expectNoChange();
});

test("connecting gives the link to the bot, 10 times a minute", async () => {
    for (let i = 0; i < 10; i++) expect(await calls.connect()).toEqual({ url: "https://t.me/my_bot?start=abcdefghij" });
    expect(await calls.connect()).toEqual({ message: "tooOften" });
    expect(spies.code).toHaveBeenCalledTimes(10);
});

describe("post now", () => {
    test.each([["sent", true], ["already", true], ["nothing", true], ["changed", false], ["refused", false], ["unknown", false]] as const)("%s has its own text", async (outcome, ok) => {
        spies.post.mockResolvedValue(outcome);
        expect(await calls.post()).toEqual({ ok, message: outcome });
        expect(spies.post).toHaveBeenCalledWith(league, "2026-12-26", expect.objectContaining({ botId: 1 }));
    });

    test.each(["", "26.12.2026", "2026-13-01"])("the day %p is refused", async (day) => {
        expect(await actions.postChannelNow(ID, day)).toEqual({ ok: false, message: "notAllowed" });
        expectNoChange();
    });

    test("a failure on the way may come after the post was sent, so the outcome is unknown", async () => {
        spies.post.mockRejectedValue(new Error("db is down"));
        expect(await calls.post()).toEqual({ ok: false, message: "unknown" });
        expect(refreshed).toHaveBeenCalled();
        expect(logged).toHaveBeenCalled();
    });

    test("10 times a minute", async () => {
        for (let i = 0; i < 10; i++) await calls.post();
        expect(await calls.post()).toEqual({ ok: false, message: "tooOften" });
        expect(spies.post).toHaveBeenCalledTimes(10);
    });
});
