import { expect, mock, test } from "bun:test";

const update = mock(async () => ({}));
mock.module("@/app/server/db/client", () => ({ prisma: { user: { update } } }));
const { userRepository } = await import("./userRepository");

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
