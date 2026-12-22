import { afterEach, expect, test } from "bun:test";
import { buildAppUrl } from "./url";

const saved = process.env.APP_ORIGIN;
afterEach(() => {
    if (saved === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = saved;
});

const redirectFor = (headers: Record<string, string>) =>
    buildAppUrl(new Request("http://0.0.0.0:3000/api", { headers }), "/dashboard").href;

test("with APP_ORIGIN set, a forged host or protocol cannot change the target", () => {
    process.env.APP_ORIGIN = "https://pickthescore.app";
    const target = "https://pickthescore.app/dashboard";

    expect(redirectFor({ "x-forwarded-host": "pickthescore.app", "x-forwarded-proto": "http" })).toBe(target);
    expect(redirectFor({ "x-forwarded-host": "evil.example" })).toBe(target);
    expect(redirectFor({})).toBe(target);
});

test("local development still redirects to itself", () => {
    process.env.APP_ORIGIN = "https://pickthescore.app";
    expect(redirectFor({ host: "localhost:3001" })).toBe("http://localhost:3001/dashboard");
});
