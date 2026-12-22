import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "@/app/actions/auth";
import { NEXT_PATH_HEADER, safeNextPath, withNext } from "@/app/lib/auth/nextPath";
import { SessionProvider } from "@/app/lib/auth/SessionContext";
import Header from "./header";

interface ProtectedLayoutProps {
    children: ReactNode;
}

export default async function ProtectedLayout({ children }: ProtectedLayoutProps) {
    // Same gate as the pages below: getSession() re-validates the user against the DB
    // and destroys the session for banned or deleted accounts.
    const session = await getSession();
    const next = safeNextPath((await headers()).get(NEXT_PATH_HEADER));
    if (!session.isLoggedIn || !session.user?.userId) {
        redirect(withNext("/login", next));
    }
    if (session.needsUsername) redirect(withNext("/welcome", next));

    return (
        <SessionProvider user={session.user}>
            <Header />
            <main className="w-full" style={{ paddingTop: 64, minHeight: "100vh" }}>
                {children}
            </main>
        </SessionProvider>
    );
}
