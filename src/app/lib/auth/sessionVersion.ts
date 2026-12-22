import type { User } from "@prisma/client";
import { signedInAs } from "./signedInAs";
import type { SessionData } from "./types";

/** A cookie from before session versions has none and counts as 0, the default of every account. */
export function isSessionCurrent(
    user: Pick<User, "isBanned" | "sessionVersion"> | null,
    cookieVersion: number | undefined,
): boolean {
    return user !== null && !user.isBanned && user.sessionVersion === (cookieVersion ?? 0);
}

/**
 * Bring a session up to date with the account, so that a username chosen on one device shows up
 * on the others. Returns false when the session has ended; it is then left as it is.
 */
export function refreshSession(session: SessionData, user: User | null): boolean {
    if (!user || !isSessionCurrent(user, session.sessionVersion)) return false;
    session.user = signedInAs(user).sessionUser;
    session.needsUsername = user.usernameChosenAt === null;
    return true;
}
