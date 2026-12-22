import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "@/app/actions/auth";
import { SessionProvider } from "@/app/lib/auth/SessionContext";
import Header from "./header";

interface ProtectedLayoutProps {
    children: ReactNode;
}

export default async function ProtectedLayout({ children }: ProtectedLayoutProps) {
    // Same gate as the pages below: getSession() re-validates the user against the DB
    // and destroys the session for banned or deleted accounts.
    const session = await getSession();
    if (!session.isLoggedIn || !session.user?.userId) {
        redirect("/login");
    }
    if (session.needsUsername) redirect("/welcome");

    return (
        <SessionProvider user={session.user}>
            <Header />
            <main className="w-full" style={{ paddingTop: 64, minHeight: "100vh" }}>
                {children}
            </main>
        </SessionProvider>
    );
}
