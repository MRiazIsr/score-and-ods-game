import { beforeEach, expect, mock, test } from "bun:test";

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
