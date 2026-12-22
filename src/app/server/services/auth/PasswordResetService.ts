import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { logError } from "@/app/lib/errors";
import type { SignedIn } from "@/app/lib/auth/types";
import { publicUrl } from "@/app/lib/oauth/url";
import { passwordResetRepository } from "@/app/server/db/repositories/passwordResetRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { sendMail, type Mail } from "@/app/server/services/mail";
import { signedInAs } from "@/app/server/services/auth/AuthService";

const HOUR_MS = 60 * 60_000;
const LINK_LIFETIME_MS = HOUR_MS;
const LINKS_PER_ACCOUNT_PER_HOUR = 3;
/** Resend's free plan sends 100 mails a day; the rest is a reserve. */
const LINKS_PER_DAY = 90;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

interface Deps {
    tokens: typeof passwordResetRepository;
    findByEmail: (email: string) => Promise<User | null>;
    sendMail: typeof sendMail;
}

export class PasswordResetService {
    private readonly deps: Deps;

    constructor(deps: Partial<Deps> = {}) {
        this.deps = {
            tokens: passwordResetRepository,
            findByEmail: (email) => userRepository.findByEmail(email),
            sendMail,
            ...deps,
        };
    }

    /**
     * Mail a link if the email has an account that may use one. Never throws and returns
     * nothing: the caller must not be able to tell the visitor what happened.
     */
    async request(email: string, renderMail: (url: string) => Omit<Mail, "to">): Promise<void> {
        const { tokens, findByEmail, sendMail } = this.deps;
        try {
            const user = await findByEmail(email);
            if (!user || user.isBanned) return;

            const now = Date.now();
            if ((await tokens.countSince(new Date(now - HOUR_MS), user.id)) >= LINKS_PER_ACCOUNT_PER_HOUR) return;
            if ((await tokens.countSince(new Date(now - 24 * HOUR_MS))) >= LINKS_PER_DAY) {
                throw new Error(`Daily limit of ${LINKS_PER_DAY} recovery mails reached`);
            }

            const token = randomBytes(32).toString("base64url");
            await tokens.issue(user.id, hashOf(token), new Date(now + LINK_LIFETIME_MS));

            const url = publicUrl("/reset-password");
            url.searchParams.set("token", token);
            await sendMail({ to: email, ...renderMail(url.href) });
        } catch (err) {
            logError("PasswordResetService.request", err);
        }
    }

    async isUsable(token: string): Promise<boolean> {
        return this.deps.tokens.isUsable(hashOf(token));
    }

    /** Null when the link does not work any more. */
    async reset(token: string, password: string): Promise<SignedIn | null> {
        // Checked first, so that made-up tokens do not cost a password hash each.
        if (!(await this.isUsable(token))) return null;
        const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
        const user = await this.deps.tokens.consume(hashOf(token), passwordHash);
        return user && signedInAs(user);
    }
}
