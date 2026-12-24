import { getSession } from "@/app/actions/auth";

/** For server actions: the signed-in player with a chosen username, or null. */
export async function playerId(): Promise<string | null> {
    const session = await getSession();
    return session.isLoggedIn && !session.needsUsername && session.user?.userId ? session.user.userId : null;
}
