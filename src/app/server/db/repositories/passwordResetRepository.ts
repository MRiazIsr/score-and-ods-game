import type { User } from "@prisma/client";
import { prisma } from "../client";

const usable = (tokenHash: string) => ({
    tokenHash,
    usedAt: null,
    expiresAt: { gt: new Date() },
    user: { isDeleted: false, isBanned: false },
});

export const passwordResetRepository = {
    /** Links issued since a moment, for one account or for the whole site. */
    async countSince(since: Date, userId?: string): Promise<number> {
        return prisma.passwordResetToken.count({ where: { createdAt: { gte: since }, userId } });
    },

    /** Store a new link and cancel the earlier ones of the account. */
    async issue(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
        await prisma.$transaction([
            prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
            prisma.passwordResetToken.create({ data: { userId, tokenHash, expiresAt } }),
        ]);
    },

    async isUsable(tokenHash: string): Promise<boolean> {
        return (await prisma.passwordResetToken.count({ where: usable(tokenHash) })) === 1;
    },

    /**
     * Use the link: set the password, prove the email and end every session.
     * Returns null when the link does not work. The conditional update claims the token,
     * so of two simultaneous submits only one gets through.
     */
    async consume(tokenHash: string, passwordHash: string): Promise<User | null> {
        return prisma.$transaction(async (tx) => {
            const claimed = await tx.passwordResetToken.updateMany({
                where: usable(tokenHash),
                data: { usedAt: new Date() },
            });
            if (claimed.count !== 1) return null;

            const { userId } = await tx.passwordResetToken.findUniqueOrThrow({ where: { tokenHash } });
            return tx.user.update({
                where: { id: userId },
                data: { passwordHash, emailVerifiedAt: new Date(), sessionVersion: { increment: 1 } },
            });
        });
    },
};
