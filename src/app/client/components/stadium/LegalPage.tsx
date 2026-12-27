"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { AppLogo } from "./Logo";
import { LanguageSwitcher } from "@/app/client/components/ui/LanguageSwitcher";
import { ThemeToggle } from "@/app/client/components/ui/ThemeToggle";

interface LegalSection {
    heading: string;
    body: string[];
}

/** The top of a page that is open without an account. */
export function PublicBar() {
    const t = useTranslations("aria");
    return (
        <div className="flex items-center justify-between">
            <Link href="/" aria-label={t("homeLink")}>
                <AppLogo />
            </Link>
            <div className="flex items-center gap-2">
                <ThemeToggle />
                <LanguageSwitcher />
            </div>
        </div>
    );
}

export function LegalPage({ page }: { page: "terms" | "privacy" }) {
    const t = useTranslations(`legal.${page}`);
    const sections = t.raw("sections") as LegalSection[];

    return (
        <main className="mx-auto min-h-screen max-w-[720px] px-5 py-8">
            <PublicBar />
            <h1 className="font-display text-[28px] sm:text-[36px]" style={{ fontWeight: 700, marginTop: 40 }}>
                {t("title")}
            </h1>
            <p className="text-ink2" style={{ fontSize: 12, marginTop: 6 }}>
                {t("updated")}
            </p>
            {sections.map(({ heading, body }) => (
                <section key={heading} style={{ marginTop: 28 }}>
                    <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>
                        {heading}
                    </h2>
                    <ul className="list-disc pl-5" style={{ marginTop: 8, fontSize: 14, lineHeight: 1.6 }}>
                        {body.map((line) => (
                            <li key={line}>{line}</li>
                        ))}
                    </ul>
                </section>
            ))}
        </main>
    );
}
