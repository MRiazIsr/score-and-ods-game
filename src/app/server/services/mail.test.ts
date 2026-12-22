import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { isMailConfigured, sendMail } from "./mail";

const env = process.env as Record<string, string | undefined>;
const saved = { APP_ORIGIN: env.APP_ORIGIN, RESEND_API_KEY: env.RESEND_API_KEY, MAIL_FROM: env.MAIL_FROM, NODE_ENV: env.NODE_ENV };
const mail = { to: "mark@x.com", subject: "Hi", text: "the link", html: "<p>the link</p>" };
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;

beforeEach(() => {
    env.RESEND_API_KEY = "re_SECRET";
    env.MAIL_FROM = "Pick The Score <no-reply@mail.pickthescore.app>";
    fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "1" }));
});
afterEach(() => {
    fetchSpy.mockRestore();
    for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete env[key];
        else env[key] = value;
    }
});

test("sends the mail through the Resend API", async () => {
    await sendMail(mail);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer re_SECRET");
    expect(JSON.parse(init?.body as string)).toEqual({ from: env.MAIL_FROM, ...mail });
});

test("a refused mail throws the status, never the key", async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ message: "domain is not verified" }, { status: 422 }));
    const err = await sendMail(mail).catch((e: Error) => e);
    expect((err as Error).message).toContain("422");
    expect((err as Error).message).toContain("domain is not verified");
    expect(Bun.inspect(err)).not.toContain("re_SECRET");
});

test("without a key: an error in production, the text in the log in development", async () => {
    delete env.RESEND_API_KEY;
    const log = spyOn(console, "log").mockImplementation(() => {});

    env.NODE_ENV = "production";
    await expect(sendMail(mail)).rejects.toThrow("RESEND_API_KEY is not set");
    expect(log).not.toHaveBeenCalled();

    env.NODE_ENV = "development";
    await sendMail(mail);
    expect(Bun.inspect(log.mock.calls)).toContain("the link");
    expect(fetchSpy).not.toHaveBeenCalled();
    log.mockRestore();
});

test("production offers recovery only with a key and a public origin", () => {
    env.NODE_ENV = "production";
    env.APP_ORIGIN = "https://pickthescore.app";
    expect(isMailConfigured()).toBe(true);
    delete env.APP_ORIGIN;
    expect(isMailConfigured()).toBe(false);
    env.APP_ORIGIN = "https://pickthescore.app";
    delete env.RESEND_API_KEY;
    expect(isMailConfigured()).toBe(false);
});
