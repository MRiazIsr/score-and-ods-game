import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { createBotApi } from "./botApi";
import { leagueLink, telegramConfig } from "./config";

const TOKEN = "123456:SECRET";
const button = { text: "Go", url: "https://t.me/bot/app?startapp=abc" };

let requests: { url: string; init: RequestInit }[];
let logged: ReturnType<typeof spyOn<Console, "error">>;
beforeEach(() => {
    requests = [];
    logged = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
    expect(Bun.inspect(logged.mock.calls)).not.toContain("SECRET");
    logged.mockRestore();
});

const botWith = (answer: () => Response) =>
    createBotApi(TOKEN, (async (url: string, init: RequestInit) => {
        requests.push({ url, init });
        return answer();
    }) as unknown as typeof fetch);
const answering = (status: number, body: unknown) => botWith(() => Response.json(body, { status }));
const failing = (error: unknown) => botWith(() => { throw error; });
const refusal = (status: number, description: string) => answering(status, { ok: false, error_code: status, description });
const send = (bot: ReturnType<typeof createBotApi>) => bot.sendPost(-1001, "<b>hi</b>", button);

test("a post is sent as HTML with one link button and no preview", async () => {
    expect(await send(answering(200, { ok: true, result: { message_id: 7 } }))).toEqual({ kind: "sent", messageId: 7 });
    const [{ url, init }] = requests;
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
        chat_id: -1001, text: "<b>hi</b>", parse_mode: "HTML", link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [[button]] },
    });
});

test("a sent post brings the present title and username of the channel, when they can be read", async () => {
    const chatOf = async (chat?: unknown) => {
        const result = await send(answering(200, { ok: true, result: { message_id: 7, chat } }));
        expect(result).toMatchObject({ kind: "sent", messageId: 7 });
        return "chat" in result ? result.chat : undefined;
    };
    expect(await chatOf({ id: -1001, type: "channel", title: "Hockey", username: "hockey" })).toEqual({ title: "Hockey", username: "hockey" });
    expect(await chatOf({ id: -1001, type: "channel", title: "Hockey" })).toEqual({ title: "Hockey", username: null });
    for (const chat of [undefined, null, "x", {}, { title: 5, username: "hockey" }]) expect(await chatOf(chat)).toBeUndefined();
});

test("every 4xx is a refusal; the channel is gone on 403 and on 'chat not found'", async () => {
    const cases: [number, string, boolean][] = [
        [400, "Bad Request: not enough rights", false], [400, "Bad Request: chat not found", true],
        [403, "Forbidden: bot was kicked", true], [429, "Too Many Requests: retry after 5", false], [409, "Conflict", false],
    ];
    for (const [status, description, gone] of cases) {
        expect(await send(refusal(status, description))).toEqual({ kind: "refused", gone, description });
    }
    expect(await send(botWith(() => new Response("<html>", { status: 403 })))).toEqual({ kind: "refused", gone: true, description: "HTTP 403" });
});

test("a token that is not accepted is a refusal that says so", async () => {
    for (const status of [401, 404]) {
        const description = `the bot token is not accepted (HTTP ${status})`;
        expect(await send(refusal(status, "Not Found"))).toEqual({ kind: "refused", gone: false, description });
        await refusal(status, "Not Found").reply(5, "x");
        expect(Bun.inspect(logged.mock.calls.at(-1))).toContain(description);
    }
    expect(logged).toHaveBeenCalledTimes(2);
});

test("a connection that was never opened is a refusal, in Node and in Bun", async () => {
    for (const code of ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"]) {
        const inBun = Object.assign(new Error(`bot${TOKEN}`), { code, path: `https://api.telegram.org/bot${TOKEN}` });
        const inNode = new TypeError(`fetch failed bot${TOKEN}`, { cause: inBun });
        for (const error of [inBun, inNode]) expect(await send(failing(error))).toEqual({ kind: "refused", gone: false, description: code });
    }
});

test("when every address of the host failed to connect, it is a refusal", async () => {
    // Node tries IPv4 and IPv6 in turn and gives the code of the first attempt.
    const attempt = (code: string, syscall: string) => Object.assign(new Error(), { code, syscall });
    const all = (...errors: Error[]) =>
        failing(new TypeError("fetch failed", { cause: Object.assign(new AggregateError(errors), { code: "ETIMEDOUT" }) }));
    const connects = [attempt("ETIMEDOUT", "connect"), attempt("EHOSTUNREACH", "connect")];
    expect(await send(all(...connects))).toEqual({ kind: "refused", gone: false, description: "ETIMEDOUT" });
    expect(await send(all(...connects, attempt("ETIMEDOUT", "read")))).toEqual({ kind: "unknown" });
    expect(await send(all())).toEqual({ kind: "unknown" });
    expect(await send(failing(new TypeError("fetch failed", { cause: attempt("ETIMEDOUT", "connect") })))).toEqual({ kind: "unknown" });
});

test("a call that never left this machine is repeated, up to four attempts", async () => {
    const lost = () => new TypeError("fetch failed", {
        cause: Object.assign(new AggregateError([Object.assign(new Error(), { syscall: "connect" })]), { code: "ETIMEDOUT" }),
    });
    const failingFirst = (times: number) => botWith(() => {
        if (requests.length <= times) throw lost();
        return Response.json({ ok: true, result: { message_id: 7 } });
    });
    expect(await send(failingFirst(3))).toEqual({ kind: "sent", messageId: 7 });
    expect(requests).toHaveLength(4);
    requests = [];
    await failingFirst(1).reply(5, "x");
    expect(requests).toHaveLength(2);
    expect(logged).not.toHaveBeenCalled();
    requests = [];
    expect(await send(failingFirst(4))).toEqual({ kind: "refused", gone: false, description: "ETIMEDOUT" });
    expect(requests).toHaveLength(4);
});

test("a call that may have reached Telegram is never repeated", async () => {
    const reset = new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "ECONNRESET" }) });
    for (const bot of [failing(reset), failing(new DOMException("x", "TimeoutError")), refusal(500, "x"), refusal(429, "x")]) {
        requests = [];
        await send(bot);
        expect(requests).toHaveLength(1);
    }
});

test("after a slow failure there is no new attempt", async () => {
    let now = 1_000_000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    try {
        const bot = botWith(() => { now += 5_000; throw Object.assign(new Error(), { code: "UND_ERR_CONNECT_TIMEOUT" }); });
        expect(await send(bot)).toMatchObject({ kind: "refused" });
        expect(requests).toHaveLength(1);
    } finally {
        clock.mockRestore();
    }
});

test("a timeout, a broken connection, 5xx and an unreadable answer are unknown, and the reason is logged", async () => {
    const withCode = (code: string) => new TypeError(`fetch failed bot${TOKEN}`, { cause: Object.assign(new Error(), { code }) });
    const cases: [ReturnType<typeof createBotApi>, string][] = [
        [failing(new DOMException(`timed out bot${TOKEN}`, "TimeoutError")), "TimeoutError"],
        [failing(withCode("ECONNRESET")), "ECONNRESET"], [failing(withCode("ETIMEDOUT")), "ETIMEDOUT"], [failing(null), "no answer"],
        [refusal(500, "chat not found"), "HTTP 500"], [refusal(502, "ECONNREFUSED"), "HTTP 502"],
        [botWith(() => new Response("<html>")), "HTTP 200"],
        ...[null, {}, { ok: true, result: true }].map((body): [ReturnType<typeof createBotApi>, string] => [answering(200, body), "HTTP 200"]),
    ];
    for (const [bot, reason] of cases) {
        expect(await send(bot)).toEqual({ kind: "unknown" });
        expect(Bun.inspect(logged.mock.calls.at(-1))).toContain(reason);
    }
    expect(logged).toHaveBeenCalledTimes(cases.length);
});

test("a private answer is plain text, and its failure is logged without the token", async () => {
    const keyboard = { remove_keyboard: true };
    await answering(200, { ok: true, result: { message_id: 1 } }).reply(5, "a < b", keyboard);
    expect(JSON.parse(requests[0].init.body as string)).toEqual({ chat_id: 5, text: "a < b", reply_markup: keyboard });
    expect(logged).not.toHaveBeenCalled();
    await refusal(403, "Forbidden: bot was blocked").reply(5, "x");
    await failing(new Error(`bot${TOKEN}`)).reply(5, "x");
    expect(logged).toHaveBeenCalledTimes(2);
    expect(Bun.inspect(logged.mock.calls[0])).toContain("bot was blocked");
});

test("the creator and administrators with the right to post may post", async () => {
    const member = (result: object) => answering(200, { ok: true, result }).canPost(-1001, 42);
    expect(await member({ status: "creator" })).toBe("yes");
    expect(JSON.parse(requests[0].init.body as string)).toEqual({ chat_id: -1001, user_id: 42 });
    expect(requests[0].url).toEndWith("/getChatMember");
    expect(await member({ status: "administrator", can_post_messages: true })).toBe("yes");
    expect(await member({ status: "administrator" })).toBe("no");
    expect(await member({ status: "member", can_post_messages: true })).toBe("no");
    expect(logged).not.toHaveBeenCalled();
    expect(await refusal(400, "Bad Request: user not found").canPost(-1001, 42)).toBe("no");
    expect(await refusal(403, "Forbidden: bot is not a member").canPost(-1001, 42)).toBe("no");
    expect(logged).toHaveBeenCalledTimes(2);
});

test("without a clear answer the right to post is unknown", async () => {
    const bots = [
        ...[401, 404, 429, 500, 502].map((status) => refusal(status, "x")),
        failing(new Error(`bot${TOKEN}`)),
        botWith(() => new Response("<html>")),
        ...[{}, { ok: true, result: true }, { ok: true, result: {} }].map((body) => answering(200, body)),
    ];
    for (const bot of bots) expect(await bot.canPost(-1001, 42)).toBe("unknown");
    expect(logged).toHaveBeenCalledTimes(bots.length);
});

test("the webhook is set with its secret and the two kinds of updates", async () => {
    await answering(200, { ok: true, result: true }).setWebhook("https://x.test/api/telegram/webhook", "hook");
    expect(requests[0].url).toEndWith("/setWebhook");
    expect(JSON.parse(requests[0].init.body as string)).toEqual({
        url: "https://x.test/api/telegram/webhook", secret_token: "hook", allowed_updates: ["message", "my_chat_member"],
    });
});

test("the webhook info and the username of the bot are what Telegram says", async () => {
    const info = { url: "https://x.test/hook", pending_update_count: 2 };
    expect(await answering(200, { ok: true, result: info }).webhookInfo()).toEqual(info);
    expect(await answering(200, { ok: true, result: { username: "my_bot" } }).username()).toBe("my_bot");
    expect(requests.map((r) => r.url.split("/").at(-1))).toEqual(["getWebhookInfo", "getMe"]);
});

test("a failed call about the bot itself throws the reason, without the token", async () => {
    const calls = [
        (bot: ReturnType<typeof createBotApi>) => bot.setWebhook("https://x.test", "hook"),
        (bot: ReturnType<typeof createBotApi>) => bot.webhookInfo(),
        (bot: ReturnType<typeof createBotApi>) => bot.username(),
    ];
    for (const call of calls) {
        expect(call(refusal(401, "Unauthorized"))).rejects.toThrow("the bot token is not accepted (HTTP 401)");
        expect(call(refusal(400, "Bad Request: bad webhook"))).rejects.toThrow("Bad Request: bad webhook");
        const error = await call(failing(Object.assign(new Error(`bot${TOKEN}`), { code: "ECONNREFUSED" }))).catch((e) => e);
        expect(error.message).toBe("ECONNREFUSED");
        expect(Bun.inspect(error)).not.toContain("SECRET");
    }
    expect(answering(200, { ok: true, result: {} }).username()).rejects.toThrow("HTTP 200");
});

test("the bot id is the first part of the token", () => {
    expect(answering(200, {}).botId).toBe(123456);
});

test("the feature is off until all four variables are set", () => {
    const env = process.env as Record<string, string | undefined>;
    const values = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: "my_bot", TELEGRAM_APP_NAME: "play", TELEGRAM_WEBHOOK_SECRET: "hook" };
    const saved = Object.keys(values).map((key) => [key, env[key]] as const);
    try {
        Object.assign(env, values);
        const config = telegramConfig()!;
        expect(config).toEqual({ token: TOKEN, username: "my_bot", app: "play", webhookSecret: "hook" });
        expect(leagueLink(config, "abc")).toBe("https://t.me/my_bot/play?startapp=abc");
        expect(leagueLink(config, "abc", "table")).toBe("https://t.me/my_bot/play?startapp=abc_t");
        for (const key of Object.keys(values)) {
            Object.assign(env, values, { [key]: "" });
            expect(telegramConfig()).toBeNull();
        }
    } finally {
        for (const [key, value] of saved) {
            if (value === undefined) delete env[key];
            else env[key] = value;
        }
    }
});
