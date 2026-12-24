import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { run } from "./run";

const env = process.env as Record<string, string | undefined>;
const values = { TELEGRAM_BOT_TOKEN: "123456:SECRET", TELEGRAM_BOT_USERNAME: "my_bot", TELEGRAM_APP_NAME: "play", TELEGRAM_WEBHOOK_SECRET: "hook", APP_ORIGIN: "https://x.test" };
const saved = Object.keys(values).map((key) => [key, env[key]] as const);

let out: ReturnType<typeof spyOn<Console, "log">>;
let err: ReturnType<typeof spyOn<Console, "error">>;
beforeEach(() => {
    Object.assign(env, values);
    out = spyOn(console, "log").mockImplementation(() => {});
    err = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
    expect(Bun.inspect([out.mock.calls, err.mock.calls])).not.toContain("SECRET");
    out.mockRestore();
    err.mockRestore();
    for (const [key, value] of saved) {
        if (value === undefined) delete env[key];
        else env[key] = value;
    }
});

const printed = () => out.mock.calls.map((c) => c.join(" "));
const failed = () => err.mock.calls.map((c) => Bun.inspect(c)).join("\n");

const counts = { sent: 0, nothing: 0, already: 0, refused: 0, unknown: 0, failed: 0 };
let calls: string[] = [];
const deps = (over: Partial<Parameters<typeof run>[1]> = {}): Parameters<typeof run>[1] => {
    calls = [];
    return {
        runDuePosts: async () => counts,
        createBot: () => ({
            setWebhook: async (url: string, secret: string) => void calls.push(`set ${url} ${secret}`),
            webhookInfo: async () => ({ url: "https://x.test/api/telegram/webhook", pending_update_count: 3, allowed_updates: ["message"], ip_address: "1.2.3.4" }),
            username: async () => "my_bot",
        }) as never,
        ...over,
    };
};

test("without all four variables every mode says off and does nothing", async () => {
    env.TELEGRAM_APP_NAME = "";
    for (const args of [[], ["--set-webhook"], ["--check"]]) {
        const d = deps({ runDuePosts: async () => { throw new Error("called"); }, createBot: () => { throw new Error("called"); } });
        expect(await run(args, d)).toBe(0);
    }
    expect(printed()).toEqual(["[channels] off", "[channels] off", "[channels] off"]);
});

test("a run with nothing due prints nothing", async () => {
    expect(await run([], deps({ runDuePosts: async () => ({ ...counts, nothing: 4, already: 1 }) }))).toBe(0);
    expect(printed()).toEqual([]);
});

test("a run with something due prints one line of counts", async () => {
    expect(await run([], deps({ runDuePosts: async () => ({ ...counts, sent: 2, refused: 1, nothing: 3 }) }))).toBe(0);
    expect(await run([], deps({ runDuePosts: async () => ({ ...counts, unknown: 1 }) }))).toBe(0);
    expect(printed()).toEqual(["[channels] sent 2, refused 1, unknown 0, failed 0", "[channels] sent 0, refused 0, unknown 1, failed 0"]);
});

test("a league that failed is in the line, and the exit code is 1", async () => {
    expect(await run([], deps({ runDuePosts: async () => ({ ...counts, sent: 2, failed: 1 }) }))).toBe(1);
    expect(await run([], deps({ runDuePosts: async () => ({ ...counts, nothing: 3, failed: 1 }) }))).toBe(1);
    expect(printed()).toEqual(["[channels] sent 2, refused 0, unknown 0, failed 1", "[channels] sent 0, refused 0, unknown 0, failed 1"]);
});

test("a crash is one error and exit code 1", async () => {
    expect(await run([], deps({ runDuePosts: async () => { throw new Error("\nno\ndatabase"); } }))).toBe(1);
    expect(err.mock.calls).toEqual([["[channels] failed: no database"]]);
});

test("--set-webhook sets the webhook of APP_ORIGIN and prints four fields", async () => {
    expect(await run(["--set-webhook"], deps())).toBe(0);
    expect(calls).toEqual(["set https://x.test/api/telegram/webhook hook"]);
    expect(printed()).toEqual([
        "url: https://x.test/api/telegram/webhook",
        "pending_update_count: 3",
        "last_error_message: -",
        "allowed_updates: message",
    ]);
});

test("--set-webhook needs an https APP_ORIGIN", async () => {
    for (const origin of [undefined, "", "http://x.test", "x.test"]) {
        if (origin === undefined) delete env.APP_ORIGIN;
        else env.APP_ORIGIN = origin;
        expect(await run(["--set-webhook"], deps())).toBe(1);
        expect(calls).toEqual([]);
    }
    expect(failed()).toContain("APP_ORIGIN");
});

test("--check prints the username and whether it is the configured one", async () => {
    expect(await run(["--check"], deps())).toBe(0);
    env.TELEGRAM_BOT_USERNAME = "My_Bot";
    expect(await run(["--check"], deps())).toBe(0);
    env.TELEGRAM_BOT_USERNAME = "other_bot";
    expect(await run(["--check"], deps())).toBe(0);
    expect(printed()).toEqual([
        "bot: @my_bot, equals TELEGRAM_BOT_USERNAME: yes",
        "bot: @my_bot, equals TELEGRAM_BOT_USERNAME: yes",
        "bot: @my_bot, equals TELEGRAM_BOT_USERNAME: no",
    ]);
});

test("--check with a token that is not accepted is exit code 1", async () => {
    const createBot = () => ({ username: async () => { throw new Error("the bot token is not accepted (HTTP 401)"); } }) as never;
    expect(await run(["--check"], deps({ createBot }))).toBe(1);
    expect(failed()).toContain("not accepted");
});

test("an unknown argument does not send posts", async () => {
    expect(await run(["--chek"], deps({ runDuePosts: async () => { throw new Error("called"); } }))).toBe(1);
    expect(failed()).toContain("--chek");
});
