import { describe, expect, test } from "bun:test";
import { createHmac } from "crypto";
import { verifyInitData } from "./initData";

const TOKEN = "1:test";
const NOW = new Date("2026-12-24T12:00:00Z");
const HOUR = 3_600_000;
const USER = { id: 42, first_name: "Ivan", username: "ivan" };

const sign = (fields: Record<string, string>, token = TOKEN) => {
    const data = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
    const key = createHmac("sha256", "WebAppData").update(token).digest();
    return new URLSearchParams({ ...fields, hash: createHmac("sha256", key).update(data).digest("hex") }).toString();
};
const fields = (at = NOW.getTime(), user: unknown = USER) =>
    ({ auth_date: String(Math.floor(at / 1000)), query_id: "q", user: JSON.stringify(user) });
const check = (raw: string) => verifyInitData(raw, TOKEN, NOW);
const invalid = { ok: false, reason: "invalid" } as const;

describe("verifyInitData", () => {
    test("a valid one gives the user", () => {
        expect(check(sign(fields()))).toEqual({ ok: true, user: USER });
    });

    test("a changed field, another token, no hash, no user, garbage → invalid", () => {
        const good = sign(fields());
        const { user: _, ...noUser } = fields();
        const { auth_date: __, ...noDate } = fields();
        for (const raw of [
            good.replace("query_id=q", "query_id=w"),
            sign(fields(), "2:other"),
            good.replace(/&hash=.*/, ""),
            good.replace(/&hash=.*/, "&hash=ab"),
            good.replace(/&hash=.*/, `&hash=${"z".repeat(64)}`),
            `${good}&query_id=q`,
            sign(noUser),
            sign(noDate),
            sign({ ...fields(), auth_date: "soon" }),
            sign({ ...fields(), user: "{" }),
            sign(fields(NOW.getTime(), null)),
            sign(fields(NOW.getTime(), { id: -1, first_name: "a" })),
            sign(fields(NOW.getTime(), { id: 1.5, first_name: "a" })),
            sign(fields(NOW.getTime(), { id: 2 ** 53, first_name: "a" })),
            sign(fields(NOW.getTime(), { id: "42", first_name: "a" })),
            sign({ ...fields(), start_param: "x".repeat(9000) }),
            "",
            "garbage",
        ]) expect(check(raw)).toEqual(invalid);
    });

    test("23 h 59 min is fine, 24 h 1 min is expired, 6 min in the future is invalid", () => {
        const at = (ms: number) => check(sign(fields(NOW.getTime() + ms)));
        expect(at(-24 * HOUR + 60_000).ok).toBe(true);
        expect(at(-24 * HOUR - 60_000)).toEqual({ ok: false, reason: "expired" });
        expect(at(4 * 60_000).ok).toBe(true);
        expect(at(6 * 60_000)).toEqual(invalid);
    });

    test("a `signature` field takes part in the check", () => {
        const raw = sign({ ...fields(), signature: "abc" });
        expect(check(raw).ok).toBe(true);
        expect(check(raw.replace("signature=abc", "signature=abd"))).toEqual(invalid);
    });
});
