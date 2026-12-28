import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { leagueLink } from "@/app/server/modules/telegram/config";
import { request, takeTurns } from "./useLeague";
import { readStart } from "./useTelegram";

const telegram = { initData: "signed", code: "abc123", tab: "games" as const };
const fetchSpy = spyOn(globalThis, "fetch");
const answerWith = (answer: () => Promise<Response>) => fetchSpy.mockImplementation(answer as unknown as typeof fetch);
const reply = (status: number, body: object = {}, headers?: Record<string, string>) =>
    answerWith(async () => Response.json(body, { status, headers }));

afterEach(() => {
    fetchSpy.mockReset();
});

describe("request", () => {
    test("reads, and saves when there are picks", async () => {
        reply(200, { games: [] });
        await request(telegram, "");
        expect(fetchSpy.mock.calls[0]).toEqual(["/api/tg/league/abc123", expect.objectContaining({ method: "GET", headers: { Authorization: "tma signed" } })]);

        const picks = [{ gameId: 1, home: 2, away: 0 }];
        await request(telegram, "/picks", { picks });
        expect(fetchSpy.mock.calls[1]).toEqual([
            "/api/tg/league/abc123/picks",
            expect.objectContaining({ method: "PUT", body: JSON.stringify({ picks }), headers: { Authorization: "tma signed", "Content-Type": "application/json" } }),
        ]);
    });

    test("a visitor of a widget has another address and a key", async () => {
        reply(200, { games: [] });
        await request({ api: "/api/widget/ru/1", key: "k" }, "/prizes");
        expect(fetchSpy.mock.calls[0]).toEqual(["/api/widget/ru/1/prizes", expect.objectContaining({ method: "GET", headers: { Authorization: "Widget k" } })]);
    });

    test.each([
        [401, "reopen"], [403, "blocked"], [404, "notFound"], [409, "taken"], [429, "tooMany"], [400, "network"], [500, "network"],
    ])("status %d", async (status, failure) => {
        reply(status, { error: "x" });
        expect(await request(telegram, "")).toBe(failure as never);
    });

    test("an answer that is not JSON is not ours, whatever its status", async () => {
        for (const status of [200, 403, 404]) {
            answerWith(async () => new Response("<html>", { status }));
            expect(await request(telegram, "")).toBe("network");
        }
    });

    test("no connection", async () => {
        answerWith(async () => { throw new TypeError("Failed to fetch"); });
        expect(await request(telegram, "")).toBe("network");
    });

    test("a code that is no code is not sent", async () => {
        for (const code of ["", "..", "a/b", "a?b"]) expect(await request({ ...telegram, code }, "")).toBe("notFound");
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test("gives up after 20 seconds", async () => {
        const timers = spyOn(globalThis, "setTimeout").mockImplementation(((giveUp: () => void) => { queueMicrotask(giveUp); return 0; }) as unknown as typeof setTimeout);
        try {
            fetchSpy.mockImplementation(((_url: string, init: RequestInit) => new Promise((_, reject) => {
                init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
            })) as unknown as typeof fetch);
            expect(await request(telegram, "")).toBe("network");
            expect(timers.mock.calls[0][1]).toBe(20_000);
        } finally {
            timers.mockRestore();
        }
    });

    test("skew: the server's clock minus ours, 0 when the server does not say", async () => {
        reply(200, { joined: true }, { Date: new Date(Date.now() + 3_600_000).toUTCString() });
        const answer = await request<{ joined: boolean }>(telegram, "");
        if (typeof answer === "string") throw new Error(answer);
        expect(answer.joined).toBe(true);
        expect(Math.abs(answer.skew - 3_600_000)).toBeLessThan(2000); // the header has whole seconds

        reply(200);
        expect(await request(telegram, "")).toEqual({ skew: 0 });
    });
});

test("the link of the results post opens the table, any other one the games", () => {
    const start = (tab?: "table") => new URL(leagueLink({ username: "my_bot", app: "play" }, "abcdefghjk", tab)).searchParams.get("startapp")!;
    expect(readStart(start())).toEqual({ code: "abcdefghjk", tab: "games" });
    expect(readStart(start("table"))).toEqual({ code: "abcdefghjk", tab: "table" });
    expect(readStart("")).toEqual({ code: "", tab: "games" });
    // No other suffix, and only one: the rest is not a code, and the server says so.
    expect(readStart("abcdefghjk_x")).toEqual({ code: "abcdefghjk_x", tab: "games" });
    expect(readStart("abcdefghjk_t_t")).toEqual({ code: "abcdefghjk_t", tab: "table" });
});

test("takeTurns: only the newest one is still current", () => {
    const take = takeTurns();
    const first = take();
    expect(first()).toBe(true);
    const second = take();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
});
