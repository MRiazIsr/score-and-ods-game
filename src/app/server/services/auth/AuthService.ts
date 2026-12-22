import argon2 from "argon2";
import type { User } from "@prisma/client";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";
import type { SignedIn, SignInInput, SignUpInput } from "@/app/lib/auth/types";

export interface GoogleSignInInput {
    googleId: string;
    email: string | null;
    /** The `email_verified` claim. */
    emailVerified: boolean;
    /** Seed for the generated username. */
    usernameHint: string;
}

function signedInAs(user: User): SignedIn {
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
    async createUser(input: SignUpInput): Promise<SignedIn> {
        const usernameTaken = await userRepository.existsByUsername(input.userName);
        if (usernameTaken) {
            throw new Error("User with this username already exists", {
                cause: FormFieldsKeysEntity.signUpGroup.USERNAME,
            });
        }

        const emailTaken = await userRepository.existsByEmail(input.email);
        if (emailTaken) {
            throw new Error("User with this email already exists", {
                cause: FormFieldsKeysEntity.signUpGroup.EMAIL,
            });
        }

        const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

        const user = await userRepository.create({
            username: input.userName,
            email: input.email,
            tag: input.tag && input.tag.length > 0 ? input.tag : null,
            passwordHash,
        });

        return signedInAs(user);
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

    async signIn(input: SignInInput): Promise<SignedIn> {
        const user = await userRepository.findByUsername(input.userName);
        if (!user || !user.passwordHash) {
            throw new Error("Invalid credentials");
        }

        if (user.isBanned) {
            throw new Error("Account suspended");
        }

        const passwordOk = await argon2.verify(user.passwordHash, input.password);
        if (!passwordOk) {
            throw new Error("Invalid credentials");
        }

        return signedInAs(user);
    }
}
