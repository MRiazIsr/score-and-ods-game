import { expect, test } from "bun:test";
import { forgetTables, keptTable } from "./tableCache";

const at = (ms: number) => new Date(1_800_000_000_000 + ms);
/** Counts its calls, and answers with the number of the call. */
const counting = () => {
    let calls = 0;
    return async () => {
        const rows = [{ userId: "u", place: ++calls, name: "Ann", points: 0, exact: 0 }];
        await Bun.sleep(1);
        return { rows, players: 1 };
    };
};
const get = async (key: [string, "week" | "season"], ms: number, load: ReturnType<typeof counting>) =>
    (await keptTable(...key, at(ms), load)).rows[0].place;

test("requests at the same moment share one query, and so do those of the next 30 seconds", async () => {
    const load = counting();
    expect(await Promise.all([get(["a", "season"], 0, load), get(["a", "season"], 0, load)])).toEqual([1, 1]);
    expect(await get(["a", "season"], 29_999, load)).toBe(1);
    expect(await get(["a", "season"], 30_000, load)).toBe(2);
});

test("each league and period has its own table", async () => {
    const load = counting();
    expect(await get(["b", "season"], 0, load)).toBe(1);
    expect(await get(["b", "week"], 0, load)).toBe(2);
    expect(await get(["c", "season"], 0, load)).toBe(3);
});

test("an error goes to everybody who waits for it, and is not kept", async () => {
    const fail = async () => { throw new Error("db is down"); };
    const both = await Promise.allSettled([keptTable("d", "season", at(0), fail), keptTable("d", "season", at(0), counting())]);
    expect(both.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(await get(["d", "season"], 0, counting())).toBe(1);
});

test("a forgotten league is read again, also when its query was still on its way; others are kept", async () => {
    const load = counting();
    await get(["e", "week"], 0, load);
    await get(["f", "season"], 0, load);
    const old = get(["e", "season"], 0, load);
    forgetTables("e");
    expect(await get(["e", "season"], 0, load)).toBe(4);
    expect(await old).toBe(3);
    expect(await get(["e", "season"], 0, load)).toBe(4);
    expect(await get(["e", "week"], 0, load)).toBe(5);
    expect(await get(["f", "season"], 0, load)).toBe(2);
});

test("an old error does not remove the table that was read after it", async () => {
    let fail!: (e: Error) => void;
    const old = keptTable("g", "season", at(0), () => new Promise((_, reject) => { fail = reject; }));
    forgetTables("g");
    const load = counting();
    expect(await get(["g", "season"], 0, load)).toBe(1);
    fail(new Error("late"));
    await expect(old).rejects.toThrow("late");
    expect(await get(["g", "season"], 0, load)).toBe(1);
});

test("expired tables are dropped", async () => {
    for (let i = 0; i < 100; i++) await keptTable(`old${i}`, "season", at(0), counting());
    await keptTable("new", "season", at(60_000), counting());
    const { channelTables } = globalThis as unknown as { channelTables: Map<string, unknown> };
    // Other test files leave tables too.
    expect([...channelTables.keys()].filter((key) => /^(old|new)/.test(key))).toEqual(["new season"]);
});
