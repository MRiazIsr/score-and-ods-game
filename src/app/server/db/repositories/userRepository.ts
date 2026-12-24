import type { Prisma, User } from "@prisma/client";
import { isUniqueViolation } from "@/app/lib/errors";
import { prisma } from "../client";

const activeUserWhere = { isDeleted: false };
const visibleUserWhere = { isDeleted: false, isBanned: false };

/** Not Telegram-only: players who came through a channel bot alone stay out of the site's own tables. */
export const siteAccountWhere = {
    OR: [{ telegramId: null }, { email: { not: null } }, { googleId: { not: null } }],
} satisfies Prisma.UserWhereInput;

const USERNAME_MAX_LEN = 64;
/** What a player may choose; generated usernames can be longer. */
const CHOSEN_USERNAME_MAX_LEN = 32;

function slugify(input: string): string {
    return input
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32);
}

function randomSuffix(bytes = 2): string {
    return Array.from(
        crypto.getRandomValues(new Uint8Array(bytes)),
        (b) => b.toString(16).padStart(2, "0"),
    ).join("");
}

export const userRepository = {
    async findById(id: string): Promise<User | null> {
        return prisma.user.findFirst({ where: { id, ...activeUserWhere } });
    },

    async findByUsername(username: string): Promise<User | null> {
        return prisma.user.findFirst({ where: { username, ...activeUserWhere } });
    },

    async findByEmail(email: string): Promise<User | null> {
        return prisma.user.findFirst({ where: { email, ...activeUserWhere } });
    },

    async findByGoogleId(googleId: string): Promise<User | null> {
        return prisma.user.findFirst({ where: { googleId, ...activeUserWhere } });
    },

    async existsByUsername(username: string): Promise<boolean> {
        const u = await prisma.user.findFirst({
            where: { username },
            select: { id: true },
        });
        return u !== null;
    },

    async existsByEmail(email: string): Promise<boolean> {
        const u = await prisma.user.findFirst({
            where: { email },
            select: { id: true },
        });
        return u !== null;
    },

    /** Also banned and deleted ones: the caller refuses them. */
    async findByTelegramId(telegramId: string): Promise<User | null> {
        return prisma.user.findUnique({ where: { telegramId } });
    },

    /** Parallel first saves give one account: the slower ones get the row of the first. */
    async createWithTelegram(telegramId: string, seed: string): Promise<User> {
        for (let attempt = 1; ; attempt++) {
            const username = await this.generateUniqueUsername(seed);
            try {
                return await prisma.user.create({ data: { username, telegramId } });
            } catch (err) {
                if (isUniqueViolation(err, "telegram_id")) return prisma.user.findUniqueOrThrow({ where: { telegramId } });
                if (attempt === 3 || !isUniqueViolation(err, "username")) throw err;
            }
        }
    },

    async create(data: Prisma.UserCreateInput): Promise<User> {
        return prisma.user.create({ data });
    },

    async createWithGoogle(data: { username: string; email: string | null; googleId: string }): Promise<User> {
        return prisma.user.create({ data });
    },

    /**
     * Link a Google identity whose email Google has verified.
     * If we never verified that email, the password was set by whoever registered it first,
     * without proof of ownership, so it is dropped together with every session opened with it.
     */
    async linkGoogleId(user: Pick<User, "id" | "emailVerifiedAt">, googleId: string): Promise<User> {
        return prisma.user.update({
            where: { id: user.id },
            data: user.emailVerifiedAt
                ? { googleId }
                : {
                    googleId,
                    emailVerifiedAt: new Date(),
                    passwordHash: null,
                    sessionVersion: { increment: 1 },
                },
        });
    },

    /**
     * Build a unique username from a seed: slugified seed + random hex suffix.
     * Retries with longer suffix on collision so we always converge.
     */
    async generateUniqueUsername(seed: string): Promise<string> {
        const base = slugify(seed) || "user";
        for (let bytes = 2; bytes <= 6; bytes++) {
            const candidate = `${base}_${randomSuffix(bytes)}`.slice(0, USERNAME_MAX_LEN);
            const taken = await this.existsByUsername(candidate);
            if (!taken) return candidate;
        }
        // Extreme fallback — should never hit with 6-byte (12 hex char) suffix space.
        throw new Error("Could not generate unique username");
    },

    /** A free username to prefill the form with: "mark", then "mark2", "mark3"… */
    async suggestUsername(seed: string): Promise<string> {
        const slug = slugify(seed);
        const base = slug.length >= 2 ? slug : "player";
        for (let n = 1; n <= 99; n++) {
            const suffix = n === 1 ? "" : String(n);
            const candidate = base.slice(0, CHOSEN_USERNAME_MAX_LEN - suffix.length) + suffix;
            if (!(await this.existsByUsername(candidate))) return candidate;
        }
        return this.generateUniqueUsername(base.slice(0, 16));
    },

    /** The choice is made once: a second call changes nothing. */
    async chooseUsername(userId: string, username: string): Promise<"ok" | "taken" | "alreadyChosen"> {
        try {
            const { count } = await prisma.user.updateMany({
                where: { id: userId, usernameChosenAt: null },
                data: { username, usernameChosenAt: new Date() },
            });
            return count === 1 ? "ok" : "alreadyChosen";
        } catch (err) {
            if (isUniqueViolation(err, "username")) return "taken";
            throw err;
        }
    },

    /** Accounts that stopped before choosing a username appear only once they have a pick. */
    async findAllForLeaderboard(ids?: string[], opts?: { siteOnly?: boolean }): Promise<User[]> {
        return prisma.user.findMany({
            where: {
                ...visibleUserWhere,
                id: ids && { in: ids },
                OR: [{ usernameChosenAt: { not: null } }, { predictions: { some: {} } }],
                AND: opts?.siteOnly ? siteAccountWhere : undefined,
            },
            orderBy: { createdAt: "asc" },
        });
    },
};
