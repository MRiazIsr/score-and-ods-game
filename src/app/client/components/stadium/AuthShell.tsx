"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AppLogo } from "./Logo";
import { AuthPreviewPanel } from "./AuthPreviewPanel";
import { LanguageSwitcher } from "@/app/client/components/ui/LanguageSwitcher";
import { ThemeToggle } from "@/app/client/components/ui/ThemeToggle";

interface AuthShellProps {
    eyebrow: string;
    headline: {
        blue: string; // upper half in brand blue
        italic: string; // lower half in italic
    };
    sub?: string;
    children: ReactNode;
    footer?: ReactNode;
}

export function AuthShell({ eyebrow, headline, sub, children, footer }: AuthShellProps) {
    const t = useTranslations();
    return (
        <div className="min-h-screen bg-paper">
            <div className="grid min-h-screen md:grid-cols-[1.05fr_1fr] grid-cols-1 items-stretch">
                    {/* form panel */}
                    <main className="flex flex-col min-h-screen px-5 py-8 md:px-10">
                        <div className="flex items-center justify-between">
                            <Link href="/" aria-label={t("aria.homeLink")} className="tap">
                                <AppLogo />
                            </Link>
                            <div className="flex items-center" style={{ gap: 10 }}>
                                <LanguageSwitcher />
                                <Link
                                    href="/"
                                    className="tap whitespace-nowrap uppercase text-ink2 hover:text-ink"
                                    style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}
                                >
                                    {t("action.back")}
                                </Link>
                            </div>
                        </div>

                        <div
                            className="flex-1 flex flex-col justify-center mx-auto w-full"
                            style={{ maxWidth: 440, paddingTop: 40, paddingBottom: 40 }}
                        >
                            <div
                                className="uppercase"
                                style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, color: "var(--ink2)" }}
                            >
                                {eyebrow}
                            </div>
                            <h1
                                className="font-hand text-[40px] sm:text-[56px]"
                                style={{
                                    lineHeight: 0.95,
                                    letterSpacing: -1.8,
                                    marginTop: 10,
                                    color: "var(--brand)",
                                    fontWeight: 400,
                                }}
                            >
                                {headline.blue}
                                <br />
                                <span style={{ color: "var(--brand-ink)", fontStyle: "italic" }}>{headline.italic}</span>
                            </h1>
                            {sub && (
                                <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginTop: 16 }}>
                                    {sub}
                                </p>
                            )}

                            <div style={{ marginTop: 28 }}>{children}</div>

                            {footer && <div style={{ marginTop: 18 }}>{footer}</div>}
                        </div>

                        <div
                            className="flex items-center justify-between uppercase text-ink2"
                            style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.5 }}
                        >
                            {t("footer.copyright")}
                            <ThemeToggle />
                        </div>
                    </main>

                    {/* preview panel */}
                    <div className="hidden md:block min-h-screen">
                        <AuthPreviewPanel />
                    </div>
            </div>
        </div>
    );
}
