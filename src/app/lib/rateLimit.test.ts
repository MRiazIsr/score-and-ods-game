import { afterEach, expect, setSystemTime, test } from "bun:test";
import { UNKNOWN_IP, clientIpFromHeaders, consumeRateLimit } from "./rateLimit";

afterEach(() => {
    setSystemTime();
});

test("blocks above the limit, per key, until the window ends", () => {
    setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const hit = (key: string) => consumeRateLimit(key, 2, 60_000).allowed;

    expect([hit("a"), hit("a"), hit("a")]).toEqual([true, true, false]);
    expect(hit("b")).toBe(true);

    setSystemTime(new Date("2026-01-01T00:01:00Z"));
    expect(hit("a")).toBe(true);
});

test("a flood of new keys does not break counting for later callers", () => {
    for (let i = 0; i < 12_000; i++) consumeRateLimit(`flood:${i}`, 1, 60_000);
    expect(consumeRateLimit("late", 1, 60_000).allowed).toBe(true);
    expect(consumeRateLimit("late", 1, 60_000).allowed).toBe(false);
});

test("the Cloudflare header wins over a client-supplied x-forwarded-for", () => {
    const headers = new Headers({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.1.1.1, 2.2.2.2" });
    expect(clientIpFromHeaders(headers)).toBe("203.0.113.7");
    headers.delete("cf-connecting-ip");
    expect(clientIpFromHeaders(headers)).toBe("1.1.1.1");
    expect(clientIpFromHeaders(new Headers())).toBe(UNKNOWN_IP);
});
