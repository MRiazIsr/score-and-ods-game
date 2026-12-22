import { afterEach, expect, test } from "bun:test";
import { buildAppUrl, publicUrl } from "./url";

// The Docker build runs the tests with NODE_ENV=production, so each test sets what it needs.
const env = process.env as Record<string, string | undefined>;
const saved = { APP_ORIGIN: env.APP_ORIGIN, NODE_ENV: env.NODE_ENV };
afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete env[key];
        else env[key] = value;
    }
});

const redirectFor = (headers: Record<string, string>) =>
    buildAppUrl(new Request("http://0.0.0.0:3000/api", { headers }), "/dashboard").href;

test("with APP_ORIGIN set, a forged host or protocol cannot change the target", () => {
    env.APP_ORIGIN = "https://pickthescore.app";
    const target = "https://pickthescore.app/dashboard";

    expect(redirectFor({ "x-forwarded-host": "pickthescore.app", "x-forwarded-proto": "http" })).toBe(target);
    expect(redirectFor({ "x-forwarded-host": "evil.example" })).toBe(target);
    expect(redirectFor({})).toBe(target);
});

test("localhost is a valid target in development, but not in production", () => {
    env.APP_ORIGIN = "https://pickthescore.app";
    env.NODE_ENV = "development";
    expect(redirectFor({ host: "localhost:3001" })).toBe("http://localhost:3001/dashboard");
    env.NODE_ENV = "production";
    expect(redirectFor({ host: "localhost:3001" })).toBe("https://pickthescore.app/dashboard");
});

test("links in emails use APP_ORIGIN, and production refuses to guess it", () => {
    env.APP_ORIGIN = "https://pickthescore.app";
    expect(publicUrl("/reset-password").href).toBe("https://pickthescore.app/reset-password");

    delete env.APP_ORIGIN;
    env.NODE_ENV = "production";
    expect(() => publicUrl("/reset-password")).toThrow("APP_ORIGIN");
    env.NODE_ENV = "development";
    expect(publicUrl("/reset-password").hostname).toBe("localhost");
});
