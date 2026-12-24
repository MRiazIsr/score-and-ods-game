import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/app/lib/auth/requireUser";
import { SessionProvider } from "@/app/lib/auth/SessionContext";
import { telegramConfig } from "@/app/server/telegram/config";
import Header from "./header";

interface ProtectedLayoutProps {
    children: ReactNode;
}

export default async function ProtectedLayout({ children }: ProtectedLayoutProps) {
    const session = await requireUser();
    const t = await getTranslations("aria");

    return (
        <SessionProvider user={session.user}>
            <a href="#content" className="skip-link">{t("skipToContent")}</a>
            <Header channels={telegramConfig() !== null} />
            <main id="content" tabIndex={-1} className="w-full" style={{ paddingTop: 64, paddingBottom: "var(--tab-bar)", minHeight: "100vh" }}>
                {children}
            </main>
        </SessionProvider>
    );
}
