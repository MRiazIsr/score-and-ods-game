import type { User } from "@prisma/client";

/** A cookie from before session versions has none and counts as 0, the default of every account. */
export function isSessionCurrent(
    user: Pick<User, "isBanned" | "sessionVersion"> | null,
    cookieVersion: number | undefined,
): boolean {
    return user !== null && !user.isBanned && user.sessionVersion === (cookieVersion ?? 0);
}
