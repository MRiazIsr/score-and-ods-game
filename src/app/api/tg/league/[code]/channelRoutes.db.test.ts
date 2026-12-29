import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { createHmac } from "crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { addChannelLeague } from "@/app/server/db/addChannelLeague.testing";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("mini app routes", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const env = {
        TELEGRAM_BOT_TOKEN: "1:x", TELEGRAM_BOT_USERNAME: "my_bot", TELEGRAM_APP_NAME: "play", TELEGRAM_WEBHOOK_SECRET: "s",
    };
    Object.assign(process.env, env);
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const league = await import("./route");
    const picks = await import("./picks/route");
    const table = await import("./table/route");
    const { userRepository } = await import("@/app/server/db/repositories/userRepository");

    const CODE = "abcdefghij";
    const initData = (id: number, at = Date.now()) => {
        const fields = { auth_date: String(Math.floor(at / 1000)), user: JSON.stringify({ id, first_name: "Ivan" }) };
        const data = Object.entries(fields).map(([k, v]) => `${k}=${v}`).join("\n");
        const key = createHmac("sha256", "WebAppData").update(env.TELEGRAM_BOT_TOKEN).digest();
        return new URLSearchParams({ ...fields, hash: createHmac("sha256", key).update(data).digest("hex") }).toString();
    };
    const request = (id: number | null, init: RequestInit = {}, query = "", at?: number) =>
        new Request(`http://localhost/api/tg${query}`, { ...init, headers: id === null ? {} : { authorization: `tma ${initData(id, at)}` } });
    const params = (code = CODE) => ({ params: Promise.resolve({ code }) });
    const put = (id: number, body: unknown) =>
        picks.PUT(request(id, { method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body) }), params());
    const answer = async (response: Response) => {
        expect(response.headers.get("cache-control")).toBe("no-store");
        return [response.status, await response.json()];
    };

    const wipe = async () => {
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.user.deleteMany();
    };
    beforeAll(async () => {
        await wipe();
        const ownerId = (await db.user.create({ data: { username: "owner" } })).id;
        await addChannelLeague(db, { ownerId, code: CODE, name: "Ice", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" });
        await db.user.create({ data: { username: "banned", telegramId: "3", isBanned: true } });
        await db.user.create({ data: { username: "deleted", telegramId: "7", isDeleted: true } });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("the look comes with the first answer", async () => {
        const { id } = await db.channelLeague.findUniqueOrThrow({ where: { code: CODE } });
        await db.privateLeague.update({ where: { id }, data: { lookBackground: "#0b1d33", lookAccent: "#e4002b", bannerKey: "b.webp" } });
        const [, body] = await answer(await league.GET(request(1), params()));
        expect(body.face).toEqual({ avatar: null, banner: "b.webp", look: { background: "#0b1d33", accent: "#e4002b", button: null, picture: null }, promo: { picture: null, url: null } });
        await db.privateLeague.update({ where: { id }, data: { lookBackground: null, lookAccent: null, bannerKey: null } });
    });

    test("200", async () => {
        expect(await answer(await league.GET(request(1), params()))).toEqual(
            [200, { channel: { title: "Ice", username: null }, joined: false, rules: { exact: 3, goalDiff: 2, outcome: 1 }, prizes: false, games: [], face: { avatar: null, banner: null, look: null, promo: { picture: null, url: null } } }]);
        expect(await answer(await put(1, { picks: [{ gameId: 5, home: 1, away: 0 }] }))).toEqual(
            [200, { results: [{ gameId: 5, result: "unknown" }] }]);
        expect(await answer(await table.GET(request(1, {}, "?period=week"), params()))).toEqual(
            [200, { rows: [], below: [], players: 0 }]);
    });

    test("400", async () => {
        const pick = { gameId: 5, home: 1, away: 0 };
        for (const body of [
            "{", {}, { picks: [] }, { picks: [{ ...pick, home: 100 }] }, { picks: [{ ...pick, away: -1 }] },
            { picks: [{ ...pick, gameId: 2 ** 31 }] }, { picks: [pick, pick] },
            { picks: Array.from({ length: 51 }, (_, i) => ({ ...pick, gameId: i + 1 })) },
        ]) expect(await answer(await put(2, body))).toEqual([400, { error: "invalid" }]);
    });

    test("401", async () => {
        expect(await answer(await league.GET(request(null), params()))).toEqual([401, { error: "invalid" }]);
        expect(await answer(await league.GET(request(1, {}, "", Date.now() - 25 * 3_600_000), params()))).toEqual([401, { error: "expired" }]);
    });

    test("403", async () => {
        for (const id of [3, 7]) expect(await answer(await league.GET(request(id), params()))).toEqual([403, { error: "blocked" }]);
        expect(await answer(await put(3, { picks: [{ gameId: 5, home: 1, away: 0 }] }))).toEqual([403, { error: "blocked" }]);
    });

    test("403: banned in this league, and only there", async () => {
        const [{ id: leagueId, ownerId }] = await db.channelLeague.findMany({ where: { code: CODE } });
        const { id: userId } = await db.user.create({ data: { username: "rude", telegramId: "18" } });
        await db.leagueBan.create({ data: { leagueId, userId, bannedById: ownerId, name: "@rude" } });
        await addChannelLeague(db, { ownerId, code: "klmnopqrst", name: "Other", mode: "ALL", timeZone: "UTC", gamesTime: "12:00", resultsTime: "09:00" });
        expect(await answer(await league.GET(request(18), params()))).toEqual([403, { error: "blocked" }]);
        expect(await answer(await put(18, { picks: [{ gameId: 5, home: 1, away: 0 }] }))).toEqual([403, { error: "blocked" }]);
        expect((await league.GET(request(18), params("klmnopqrst"))).status).toBe(200);
    });

    test("404: a wrong code, the feature off", async () => {
        for (const code of ["jihgfedcba", "ABCDEFGHIJ", "short"]) {
            expect(await answer(await league.GET(request(4), params(code)))).toEqual([404, { error: "notFound" }]);
        }
        delete process.env.TELEGRAM_BOT_TOKEN;
        try {
            expect(await answer(await league.GET(request(null), params()))).toEqual([404, { error: "notFound" }]);
        } finally {
            Object.assign(process.env, env);
        }
    });

    test("400 for a huge body, which is not read to its end", async () => {
        const chunk = new TextEncoder().encode(" ".repeat(4096));
        let sent = 0;
        let cancelled = false;
        const body = new ReadableStream<Uint8Array>({
            pull(controller) {
                if (++sent > 25_600) controller.close(); // 100 MB
                else controller.enqueue(chunk);
            },
            cancel() {
                cancelled = true;
            },
        });
        const huge = request(8, { method: "PUT", body });
        expect(huge.headers.get("content-length")).toBeNull();
        expect(await answer(await picks.PUT(huge, params()))).toEqual([400, { error: "invalid" }]);
        expect(cancelled).toBe(true);
        expect(sent).toBeLessThan(10);
    });

    test("404: the owner of the league is banned or deleted", async () => {
        for (const data of [{ isBanned: true }, { isDeleted: true }]) {
            await db.user.update({ where: { username: "owner" }, data });
            expect(await answer(await league.GET(request(9), params()))).toEqual([404, { error: "notFound" }]);
            await db.user.update({ where: { username: "owner" }, data: { isBanned: false, isDeleted: false } });
        }
    });

    test("500 without details", async () => {
        const broken = spyOn(userRepository, "findByTelegramId").mockRejectedValue(new Error("secret detail"));
        const logged = spyOn(console, "error").mockImplementation(() => {});
        try {
            expect(await answer(await league.GET(request(10), params()))).toEqual([500, { error: "failed" }]);
            expect(logged).toHaveBeenCalled();
        } finally {
            broken.mockRestore();
            logged.mockRestore();
        }
    });

    test("429 after 60 a minute per Telegram id", async () => {
        for (let i = 0; i < 60; i++) expect((await table.GET(request(5), params())).status).toBe(200);
        const response = await table.GET(request(5), params("jihgfedcba"));
        expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
        expect(await answer(response)).toEqual([429, { error: "tooMany" }]);
        expect((await table.GET(request(6), params())).status).toBe(200);
    });
});
