import { beforeEach, expect, mock, test } from "bun:test";

const update = mock(async () => ({}));
const updateMany = mock(async (_args: { where: object; data: object }) => ({ count: 1 }));
const findMany = mock(async (_args: { where: object }) => []);
/** Usernames that are already taken. */
let taken = new Set<string>();
const findFirst = mock(async ({ where }: { where: { username: string } }) =>
    taken.has(where.username) ? { id: "other" } : null,
);
mock.module("@/app/server/db/client", () => ({ prisma: { user: { update, updateMany, findMany, findFirst } } }));
const { userRepository } = await import("./userRepository");

beforeEach(() => {
    taken = new Set();
    updateMany.mockClear();
});

const lastData = () => (update.mock.calls.at(-1) as unknown as [{ data: Record<string, unknown> }])[0].data;

test("linking Google to an unverified account drops the unproven password", async () => {
    await userRepository.linkGoogleId({ id: "u1", emailVerifiedAt: null }, "g1");
    expect(lastData().googleId).toBe("g1");
    expect(lastData().passwordHash).toBeNull();
    expect(lastData().emailVerifiedAt).toBeInstanceOf(Date);
    expect(lastData().sessionVersion).toEqual({ increment: 1 });
});

test("linking Google to a verified account keeps the password", async () => {
    await userRepository.linkGoogleId({ id: "u1", emailVerifiedAt: new Date() }, "g1");
    expect(lastData()).toEqual({ googleId: "g1" });
});

test("the suggested username is the seed, then numbered", async () => {
    expect(await userRepository.suggestUsername("Mark")).toBe("mark");
    taken = new Set(["mark"]);
    expect(await userRepository.suggestUsername("mark")).toBe("mark2");
    taken = new Set(["mark", "mark2"]);
    expect(await userRepository.suggestUsername("mark")).toBe("mark3");
});

test("a seed without a usable username becomes player", async () => {
    expect(await userRepository.suggestUsername("a")).toBe("player");
    expect(await userRepository.suggestUsername("марк")).toBe("player");
});

test("a numbered suggestion still fits into 32 characters", async () => {
    taken = new Set(["x".repeat(32)]);
    expect(await userRepository.suggestUsername("x".repeat(40))).toBe("x".repeat(31) + "2");
});

test("a username is stored only while the player has not chosen one", async () => {
    expect(await userRepository.chooseUsername("u1", "mark")).toBe("ok");
    const [{ where, data }] = updateMany.mock.calls[0];
    expect(where).toEqual({ id: "u1", usernameChosenAt: null });
    expect(data).toEqual({ username: "mark", usernameChosenAt: expect.any(Date) });

    updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await userRepository.chooseUsername("u1", "mark")).toBe("alreadyChosen");
});

test("two players submit one username at once: the second hears that it is taken", async () => {
    updateMany.mockImplementationOnce(async () => {
        throw Object.assign(new Error("Unique constraint failed"), {
            code: "P2002",
            meta: { driverAdapterError: { cause: { table: "users", constraint: { index: "users_username_key" } } } },
        });
    });
    expect(await userRepository.chooseUsername("u1", "mark")).toBe("taken");
});

test("the leaderboard leaves out accounts that never finished sign-up", async () => {
    await userRepository.findAllForLeaderboard();
    expect(findMany.mock.calls[0][0].where).toEqual({
        widgetLeagueId: null,
        isDeleted: false,
        isBanned: false,
        OR: [{ usernameChosenAt: { not: null } }, { predictions: { some: {} } }],
    });
});
