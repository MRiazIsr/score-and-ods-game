import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions } from "./definitions";
import type { SessionData, SignedIn } from "./types";

/** Sign the visitor in. Everything else in the cookie, such as the language, stays. */
export async function openSession({ sessionUser, sessionVersion }: SignedIn): Promise<void> {
    const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
    session.isLoggedIn = true;
    session.user = sessionUser;
    session.sessionVersion = sessionVersion;
    await session.save();
}
