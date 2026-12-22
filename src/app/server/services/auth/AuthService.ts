import argon2 from "argon2";
import type { User } from "@prisma/client";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { isUniqueViolation } from "@/app/lib/errors";
import type { SignedIn, SignInInput, SignUpInput } from "@/app/lib/auth/types";

const EMAIL_TAKEN = "User with this email already exists";

let dummyHashPromise: Promise<string> | undefined;
const dummyHash = () => (dummyHashPromise ??= argon2.hash("no account has this password", { type: argon2.argon2id }));

export interface GoogleSignInInput {
    googleId: string;
    email: string | null;
    /** The `email_verified` claim. */
    emailVerified: boolean;
    /** Seed for the generated username. */
    usernameHint: string;
}

export function signedInAs(user: User): SignedIn {
    return {
        sessionUser: {
            userId: user.id,
            userName: user.username,
            tag: user.tag,
            email: user.email,
            isAdmin: user.isAdmin,
        },
        sessionVersion: user.sessionVersion,
    };
}

export class AuthService {
    /** The username is a generated one; the player replaces it on /welcome. */
    async createUser({ email, password }: SignUpInput): Promise<SignedIn> {
        if (await userRepository.existsByEmail(email)) throw new Error(EMAIL_TAKEN);

        const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
        const username = await userRepository.generateUniqueUsername(email.split("@")[0]);
        try {
            return signedInAs(await userRepository.create({ username, email, passwordHash }));
        } catch (err) {
            // Two sign-ups with one email at the same moment both pass the check above.
            if (isUniqueViolation(err, "email")) throw new Error(EMAIL_TAKEN);
            throw err;
        }
    }

    /**
     * Find or create the user behind a Google identity:
     *  1. Match by Google id.
     *  2. Match by an email that Google has verified and link the Google id to that user.
     *  3. Create a new user without a password, with a generated username.
     */
    async signInWithGoogle(input: GoogleSignInInput): Promise<SignedIn> {
        const { googleId, email, emailVerified, usernameHint } = input;

        const byGoogleId = await userRepository.findByGoogleId(googleId);
        if (byGoogleId) {
            if (byGoogleId.isBanned) throw new Error("Account suspended");
            return signedInAs(byGoogleId);
        }

        if (email && emailVerified) {
            const byEmail = await userRepository.findByEmail(email);
            if (byEmail) {
                if (byEmail.isBanned) throw new Error("Account suspended");
                return signedInAs(await userRepository.linkGoogleId(byEmail, googleId));
            }
        }

        const username = await userRepository.generateUniqueUsername(usernameHint);
        return signedInAs(await userRepository.createWithGoogle({ username, email, googleId }));
    }

    /**
     * Unknown accounts and accounts without a password cost the same password check,
     * and a ban is named only after the right password. Otherwise the answer or its
     * timing would tell whether an email is registered.
     */
    async signIn({ identifier, password }: SignInInput): Promise<SignedIn> {
        const user = identifier.includes("@")
            ? await userRepository.findByEmail(identifier)
            : await userRepository.findByUsername(identifier);

        const passwordOk = await argon2.verify(user?.passwordHash ?? (await dummyHash()), password);
        if (!user?.passwordHash || !passwordOk) throw new Error("Invalid credentials");
        if (user.isBanned) throw new Error("Account suspended");

        return signedInAs(user);
    }
}
