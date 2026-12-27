import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import argon2 from "argon2";

type Row = Record<string, unknown>;
const findFirst = mock(async (_args: { where: Row }): Promise<Row | null> => null);
const create = mock(async ({ data }: { data: Row }): Promise<Row> => ({ id: "new", sessionVersion: 0, ...data }));
const update = mock(async (_args: { data: Row }): Promise<Row> => ({}));
mock.module("@/app/server/db/client", () => ({ prisma: { user: { findFirst, create, update } } }));
const { AuthService } = await import("./AuthService");

const service = new AuthService();
const mark: Row = {
    id: "u1",
    username: "mark",
    email: "mark@x.com",
    tag: null,
    isAdmin: false,
    isBanned: false,
    emailVerifiedAt: null,
    sessionVersion: 0,
};
/** Answers a lookup by one field and nothing else. */
const only = (field: string, row: Row) => async ({ where }: { where: Row }) => (field in where ? row : null);

beforeEach(() => {
    findFirst.mockReset().mockResolvedValue(null);
    create.mockClear();
    update.mockReset().mockResolvedValue({});
});

const verify = spyOn(argon2, "verify");
beforeEach(() => {
    verify.mockClear();
});
afterAll(() => {
    verify.mockRestore();
});

const google = { googleId: "g1", email: "mark@x.com", emailVerified: true, usernameHint: "mark" };

test("Google sign-in that drops a password returns the raised version", async () => {
    findFirst.mockImplementation(only("email", mark));
    update.mockResolvedValue({ ...mark, sessionVersion: 1 });
    const signedIn = await service.signInWithGoogle(google);
    expect(signedIn.sessionVersion).toBe(1);
    expect(signedIn.sessionUser.userId).toBe("u1");
});

test("Google sign-in never links an email that Google did not verify", async () => {
    findFirst.mockImplementation(only("email", mark));
    await service.signInWithGoogle({ ...google, emailVerified: false });
    expect(update).not.toHaveBeenCalled();
});

const passwordHash = await argon2.hash("Passw0rd!");
const right = "Passw0rd!";

test("signs in by email", async () => {
    findFirst.mockImplementation(only("email", { ...mark, passwordHash }));
    expect((await service.signIn({ identifier: "mark@x.com", password: right })).sessionUser.userId).toBe("u1");
    expect(findFirst.mock.calls[0][0].where.email).toBe("mark@x.com");
});

test("signs in by username", async () => {
    findFirst.mockImplementation(only("username", { ...mark, passwordHash }));
    expect((await service.signIn({ identifier: "mark", password: right })).sessionUser.userId).toBe("u1");
    expect(findFirst.mock.calls[0][0].where.username).toBe("mark");
});

test("an unknown account costs a password check, like a known one", async () => {
    await expect(service.signIn({ identifier: "nobody", password: right })).rejects.toThrow("Invalid credentials");
    expect(verify).toHaveBeenCalledTimes(1);
});

test("a Google-only account answers like a wrong password", async () => {
    findFirst.mockImplementation(only("username", { ...mark, passwordHash: null }));
    await expect(service.signIn({ identifier: "mark", password: right })).rejects.toThrow("Invalid credentials");
    expect(verify).toHaveBeenCalledTimes(1);
});

test("a ban is named only after the right password", async () => {
    findFirst.mockImplementation(only("username", { ...mark, passwordHash, isBanned: true }));
    await expect(service.signIn({ identifier: "mark", password: "wrong" })).rejects.toThrow("Invalid credentials");
    await expect(service.signIn({ identifier: "mark", password: right })).rejects.toThrow("Account suspended");
});

test("sign-up stores a generated username that the player still has to replace", async () => {
    await service.createUser({ email: "mark@x.com", password: right });
    const { data } = create.mock.calls[0][0];
    expect(data.username).toMatch(/^mark_[0-9a-f]{4}$/);
    expect(data.usernameChosenAt).toBeUndefined();
    expect(data.email).toBe("mark@x.com");
});

test("two sign-ups with one email at once: the second hears that it is taken", async () => {
    create.mockImplementationOnce(async () => {
        throw Object.assign(new Error("Unique constraint failed"), {
            code: "P2002",
            meta: { driverAdapterError: { cause: { table: "users", constraint: { index: "users_email_key" } } } },
        });
    });
    await expect(service.createUser({ email: "mark@x.com", password: right })).rejects.toThrow(
        "User with this email already exists",
    );
});
