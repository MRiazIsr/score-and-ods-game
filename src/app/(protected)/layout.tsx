import type { ReactNode } from "react";
import { requireUser } from "@/app/lib/auth/requireUser";
import { SessionProvider } from "@/app/lib/auth/SessionContext";
import Header from "./header";

interface ProtectedLayoutProps {
    children: ReactNode;
}

export default async function ProtectedLayout({ children }: ProtectedLayoutProps) {
    const session = await requireUser();

    return (
        <SessionProvider user={session.user}>
            <Header />
            <main className="w-full" style={{ paddingTop: 64, paddingBottom: "var(--tab-bar)", minHeight: "100vh" }}>
                {children}
            </main>
        </SessionProvider>
    );
}
