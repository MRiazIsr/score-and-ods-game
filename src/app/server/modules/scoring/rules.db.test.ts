import { afterAll, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { OwnRules, ownRules, rulesOf, standardRules } from "./index";
import { scorePrediction } from "./standard";

const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

test("without valid rules of its own a league has ours", () => {
    const own = { module: "own", exact: 5, goalDiff: 3, outcome: 1 };
    expect(rulesOf(own).points).toEqual({ exact: 5, goalDiff: 3, outcome: 1 });
    for (const stored of [null, undefined, {}, "own", { ...own, module: "gone" }, { ...own, exact: "5" }, { ...own, outcome: undefined }]) expect(rulesOf(stored)).toBe(standardRules);
    expect(standardRules.points).toEqual({ exact: 3, goalDiff: 2, outcome: 1 });
});

test.each([
    [5, 3, 1, true], [1, 0, 0, true], [100, 100, 100, true], [3, 0, 0, true],
    [0, 0, 0, false], [101, 1, 1, false], [2.5, 1, 1, false], [3, 2, -1, false], [NaN, 2, 1, false], [2, 3, 1, false], [3, 1, 2, false],
])("points %p / %p / %p can be set: %p", (exact, goalDiff, outcome, ok) => {
    expect(OwnRules.safeParse({ module: "own", exact, goalDiff, outcome }).success).toBe(ok);
});

describe.skipIf(!url)("rules in SQL", () => {
    if (!url) return;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    afterAll(() => db.$disconnect());

    test.each([["ours", standardRules], ["own", ownRules({ exact: 50, goalDiff: 7, outcome: 2 })]] as const)("%s: the same as for one match, for every prediction and score", async (_name, rules) => {
        const goals = [0, 1, 2, 3, 4];
        const pairs = goals.flatMap((home) => goals.map((away) => ({ home, away })));
        const all = pairs.flatMap((pick) => pairs.map((actual) => ({ stored: scorePrediction(pick, actual), points: rules.score(pick, actual) })));
        const found = await db.$queryRaw<{ points: number }[]>`
            SELECT ${rules.sql} AS points
            FROM unnest(${all.map((x) => x.stored.points)}::int[], ${all.map((x) => x.stored.rule)}::text[]) WITH ORDINALITY pr(points_awarded, points_rule, i) ORDER BY i`;
        expect(found.map((x) => x.points)).toEqual(all.map((x) => x.points));
        expect(await db.$queryRaw<{ points: null }[]>`SELECT ${rules.sql} AS points FROM (VALUES (NULL::int, NULL::text)) pr(points_awarded, points_rule)`).toEqual([{ points: null }]);
    });
});
