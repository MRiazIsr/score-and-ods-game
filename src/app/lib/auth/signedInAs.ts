import type { User } from "@prisma/client";
import type { SignedIn } from "./types";

/** What the session cookie holds about an account. */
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
