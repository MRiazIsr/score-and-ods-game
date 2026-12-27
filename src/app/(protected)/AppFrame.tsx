import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { SessionProvider } from "@/app/lib/auth/SessionContext";
import type { SessionUser } from "@/app/lib/auth/types";
import Header from "./header";

/** The menu of the site around a page, for a signed-in player. */
export async function AppFrame({ user, children }: { user: SessionUser; children: ReactNode }) {
    const t = await getTranslations("aria");
    return (
        <SessionProvider user={user}>
            <a href="#content" className="skip-link">{t("skipToContent")}</a>
            <Header />
            <main id="content" tabIndex={-1} className="w-full" style={{ paddingTop: 64, paddingBottom: "var(--tab-bar)", minHeight: "100vh" }}>
                {children}
            </main>
        </SessionProvider>
    );
}
