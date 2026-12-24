import { afterAll, afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { POST } from "./route";

const env = {
    TELEGRAM_BOT_TOKEN: "123456:SECRET", TELEGRAM_BOT_USERNAME: "my_bot", TELEGRAM_APP_NAME: "play", TELEGRAM_WEBHOOK_SECRET: "hook",
};
const before = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));

let claim: ReturnType<typeof spyOn<typeof channelLeagueRepository, "claimConnectCode">>;
let sent: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
let logged: ReturnType<typeof spyOn<Console, "error">>;
beforeEach(() => {
    Object.assign(process.env, env);
    claim = spyOn(channelLeagueRepository, "claimConnectCode").mockResolvedValue(null);
    sent = spyOn(globalThis, "fetch").mockImplementation((async () => Response.json({ ok: true })) as unknown as typeof fetch);
    logged = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
    claim.mockRestore();
    sent.mockRestore();
    logged.mockRestore();
});
afterAll(() => {
    for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    }
});

const update = JSON.stringify({
    update_id: 987654,
    message: { from: { id: 42, is_bot: false }, chat: { id: 42, type: "private" }, text: "/start abcdefghij" },
});
const post = (secret: string | null, body = update) => {
    const request = new Request("http://localhost/api/telegram/webhook", {
        method: "POST", body, headers: secret === null ? {} : { "X-Telegram-Bot-Api-Secret-Token": secret },
    });
    return { request, response: POST(request) };
};
const answer = async (response: Promise<Response>) => {
    const r = await response;
    expect(r.headers.get("cache-control")).toBe("no-store");
    return [r.status, await r.text()];
};

test("no secret or a wrong one is refused before the body is read", async () => {
    for (const secret of [null, "", "hooK", "hook2", "hoo"]) {
        const { request, response } = post(secret);
        expect(await answer(response)).toEqual([401, ""]);
        expect(request.bodyUsed).toBe(false);
    }
    expect(claim).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
});

test("an update is handled", async () => {
    expect(await answer(post("hook").response)).toEqual([200, ""]);
    expect(claim).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledTimes(1);
});

test("a broken body is 200", async () => {
    expect(await answer(post("hook", "{SECRET").response)).toEqual([200, ""]);
    expect(claim).not.toHaveBeenCalled();
});

test("an exception is 200 and a log line without the update and the token", async () => {
    claim.mockRejectedValue(new Error("abcdefghij 123456:SECRET"));
    expect(await answer(post("hook").response)).toEqual([200, ""]);
    expect(logged).toHaveBeenCalledTimes(1);
    const line = Bun.inspect(logged.mock.calls);
    expect(line).toContain("telegram.webhook");
    expect(line).toContain("987654");
    expect(line).not.toContain("abcdefghij");
    expect(line).not.toContain("SECRET");
});

test("404 when the feature is off", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect(await answer(post("hook").response)).toEqual([404, ""]);
    expect(claim).not.toHaveBeenCalled();
});
