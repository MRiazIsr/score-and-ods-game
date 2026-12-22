import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/app/actions/auth";
import { NEXT_PATH_HEADER, safeNextPath, withNext } from "./nextPath";

/**
 * Gate of every protected page and of their layout: a signed-in player with a chosen username,
 * or a redirect that leads back here. Pages need it too, because a click inside the app renders
 * only the page, and the session may have ended on another device.
 */
export async function requireUser() {
    const session = await getSession();
    const next = safeNextPath((await headers()).get(NEXT_PATH_HEADER));
    if (!session.isLoggedIn || !session.user?.userId) redirect(withNext("/login", next));
    if (session.needsUsername) redirect(withNext("/welcome", next));
    return session;
}
