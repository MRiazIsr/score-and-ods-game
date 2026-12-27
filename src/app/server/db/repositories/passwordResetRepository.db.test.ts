/**
 * Needs a real, throwaway Postgres with the migrations applied. Run this file alone:
 *   DATABASE_URL=$URL TEST_DATABASE_URL=$URL bun test src/app/server/db/repositories/passwordResetRepository.db.test.ts
 * Without TEST_DATABASE_URL it is skipped, as in the Docker build.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import type { PrismaClient } from "@prisma/client";
import type { passwordResetRepository as Repository } from "./passwordResetRepository";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("password reset tokens", () => {
    let db: PrismaClient;
    let tokens: typeof Repository;
    let userId: string;
    const inAnHour = () => new Date(Date.now() + 60 * 60_000);

    beforeAll(async () => {
        const { PrismaClient } = await import("@prisma/client");
        db = new PrismaClient({ adapter: new PrismaPg(url!) });
        tokens = (await import("./passwordResetRepository")).passwordResetRepository;
    });
    afterAll(async () => {
        await db.user.deleteMany({ where: { username: "reset_test" } });
        await db.$disconnect();
    });
    beforeEach(async () => {
        await db.user.deleteMany({ where: { username: "reset_test" } });
        const user = await db.user.create({
            data: { username: "reset_test", email: "reset@test.local", passwordHash: "old" },
        });
        userId = user.id;
    });
    const user = () => db.user.findUniqueOrThrow({ where: { id: userId } });

    test("a token works once", async () => {
        await tokens.issue(userId, "h1", inAnHour());
        expect(await tokens.isUsable("h1")).toBe(true);
        expect((await tokens.consume("h1", "new"))?.sessionVersion).toBe(1);
        expect(await user()).toMatchObject({ passwordHash: "new", sessionVersion: 1, emailVerifiedAt: expect.any(Date) });

        expect(await tokens.isUsable("h1")).toBe(false);
        expect(await tokens.consume("h1", "newer")).toBeNull();
        expect((await user()).passwordHash).toBe("new");
    });

    test("of two submits at the same moment exactly one wins", async () => {
        await tokens.issue(userId, "h1", inAnHour());
        const results = await Promise.all([tokens.consume("h1", "first"), tokens.consume("h1", "second")]);
        const winners = results.filter((r) => r !== null);
        expect(winners).toHaveLength(1);
        expect(await user()).toMatchObject({ passwordHash: winners[0].passwordHash, sessionVersion: 1 });
    });

    test("expired and unknown tokens do nothing", async () => {
        await tokens.issue(userId, "h1", new Date(Date.now() - 1000));
        expect(await tokens.isUsable("h1")).toBe(false);
        expect(await tokens.consume("h1", "new")).toBeNull();
        expect(await tokens.consume("nope", "new")).toBeNull();
        expect((await user()).passwordHash).toBe("old");
    });

    test("a new link cancels the previous one", async () => {
        await tokens.issue(userId, "h1", inAnHour());
        await tokens.issue(userId, "h2", inAnHour());
        expect(await tokens.isUsable("h1")).toBe(false);
        expect(await tokens.isUsable("h2")).toBe(true);
        expect(await tokens.countSince(new Date(Date.now() - 60_000), userId)).toBe(2);
    });

    test("a banned account cannot use its link", async () => {
        await tokens.issue(userId, "h1", inAnHour());
        await db.user.update({ where: { id: userId }, data: { isBanned: true } });
        expect(await tokens.consume("h1", "new")).toBeNull();
    });

    test("deleting the account deletes its links", async () => {
        await tokens.issue(userId, "h1", inAnHour());
        await db.user.delete({ where: { id: userId } });
        expect(await db.passwordResetToken.count({ where: { userId } })).toBe(0);
    });
});
