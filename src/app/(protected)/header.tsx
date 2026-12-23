"use client";

import { useSession } from "@/app/lib/auth/SessionContext";
import { useActionState, useRef, useState } from "react";
import { ChartNoAxesColumn, House, Ticket, Trophy } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AppLogo } from "@/app/client/components/stadium/Logo";
import { LanguageSwitcher } from "@/app/client/components/ui/LanguageSwitcher";
import { ThemeToggle } from "@/app/client/components/ui/ThemeToggle";

function useNavItems() {
    const t = useTranslations("nav");
    return [
        { href: "/dashboard", label: t("dashboard"), short: t("dashboard"), Icon: House },
        { href: "/leagues", label: t("leagues"), short: t("leagues"), Icon: Trophy },
        { href: "/bets", label: t("bets"), short: t("bets"), Icon: Ticket },
        { href: "/scoreboard", label: t("scoreboard"), short: t("scoreboardShort"), Icon: ChartNoAxesColumn },
    ];
}

export default function Header() {
    const [, logOut, pending] = useActionState(signOut, undefined);
    const session = useSession();
    const pathname = usePathname();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuButtonRef = useRef<HTMLButtonElement>(null);
    const t = useTranslations();
    const navItemsList = useNavItems();

    const name =
        session?.user?.tag ||
        (session?.user?.userName ? `@${session.user.userName}` : "") ||
        "Player";
    const initial = name.replace(/^@/, "").slice(0, 2).toUpperCase();

    const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/") || (href === "/leagues" && pathname.startsWith("/league/"));

    return (
        <>
        <header
            className="fixed top-0 left-0 right-0 z-50"
            onKeyDown={(e) => {
                if (e.key !== "Escape" || !menuOpen) return;
                setMenuOpen(false);
                menuButtonRef.current?.focus();
            }}
            style={{
                height: 56,
                background: "var(--card)",
                borderBottom: "1px solid var(--line)",
            }}
        >
            <div
                className="flex items-center justify-between h-full"
                style={{ maxWidth: 1200, margin: "0 auto", padding: "0 20px" }}
            >
                {/* left: logo + primary nav */}
                <div className="flex items-center gap-3 lg:gap-6">
                    <Link href="/dashboard" aria-label={t("aria.homeLink")} className="tap">
                        <AppLogo />
                    </Link>

                    <nav className="hidden gap-1 md:flex" aria-label={t("nav.main")}>
                        {navItemsList.map((item) => {
                            const active = isActive(item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    aria-current={active ? "page" : undefined}
                                    className="whitespace-nowrap"
                                    style={{
                                        padding: "7px 10px",
                                        background: active ? "var(--brand-soft)" : "transparent",
                                        color: active ? "var(--brand)" : "var(--ink2)",
                                        borderRadius: 4,
                                        fontSize: 14,
                                        fontWeight: active ? 700 : 500,
                                        transition: "background 0.15s, color 0.15s",
                                    }}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                {/* right: avatar + sign out */}
                <div className="hidden items-center gap-3 md:flex">
                    <ThemeToggle />
                    <LanguageSwitcher />
                    <div className="hidden whitespace-nowrap text-right text-ink2 lg:block" style={{ fontSize: 13, lineHeight: 1.2 }}>
                        <div className="uppercase" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>
                            {t("header.signedIn")}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>{name}</div>
                    </div>
                    <div
                        aria-hidden
                        className="flex items-center justify-center font-display"
                        style={{
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            background: "var(--red-fill)",
                            color: "var(--on-fill)",
                            fontSize: 12,
                            fontWeight: 700,
                        }}
                    >
                        {initial}
                    </div>
                    <form action={logOut}>
                        <button
                            type="submit"
                            disabled={pending}
                            className="uppercase"
                            style={{
                                padding: "7px 12px",
                                background: "transparent",
                                color: pending ? "var(--draw-strong)" : "var(--ink2)",
                                border: "1.5px solid var(--line)",
                                borderRadius: 4,
                                fontSize: 12,
                                fontWeight: 700,
                                letterSpacing: 0.5,
                                cursor: pending ? "not-allowed" : "pointer",
                                fontFamily: "inherit",
                            }}
                        >
                            {pending ? t("header.signingOut") : t("header.signOut")}
                        </button>
                    </form>
                </div>

                {/* phone: profile, language and sign-out */}
                <button
                    ref={menuButtonRef}
                    type="button"
                    className="font-display md:hidden"
                    onClick={() => setMenuOpen((v) => !v)}
                    aria-label={`${initial}, ${t("aria.toggleMenu")}`}
                    aria-expanded={menuOpen}
                    aria-controls="profile-menu"
                    style={{
                        width: 44,
                        height: 44,
                        padding: 5,
                        marginRight: -5,
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                    }}
                >
                    <span
                        className="flex h-full w-full items-center justify-center rounded-full"
                        style={{ background: "var(--red-fill)", color: "var(--on-fill)", fontSize: 12, fontWeight: 700 }}
                    >
                        {initial}
                    </span>
                </button>
            </div>

            {/* mobile drawer */}
            {menuOpen && (
                <div
                    id="profile-menu"
                    className="flex flex-wrap items-center justify-between gap-3 md:hidden"
                    style={{
                        position: "absolute",
                        top: 56,
                        left: 0,
                        right: 0,
                        background: "var(--card)",
                        borderBottom: "1px solid var(--line)",
                        boxShadow: "0 12px 24px rgba(15,25,15,0.08)",
                        padding: 16,
                    }}
                >
                    <div className="text-ink2" style={{ flexBasis: "100%", fontSize: 14 }}>
                        {t("header.signedInAs")} <strong style={{ color: "var(--ink)" }}>{name}</strong>
                    </div>
                    <LanguageSwitcher />
                    <ThemeToggle />
                    <form action={logOut}>
                        <button
                            type="submit"
                            disabled={pending}
                            style={{
                                padding: "0 18px",
                                background: "transparent",
                                color: "var(--ink)",
                                border: "1.5px solid var(--line)",
                                borderRadius: 6,
                                fontSize: 14,
                                fontWeight: 700,
                                cursor: pending ? "not-allowed" : "pointer",
                            }}
                        >
                            {pending ? t("header.signingOut") : t("header.signOut")}
                        </button>
                    </form>
                </div>
            )}
        </header>

        {/* phone tab bar */}
        <nav
            className="fixed bottom-0 left-0 right-0 z-50 grid md:hidden"
            aria-label={t("nav.main")}
            style={{
                height: "var(--tab-bar)",
                paddingBottom: "env(safe-area-inset-bottom, 0px)",
                gridTemplateColumns: `repeat(${navItemsList.length}, 1fr)`,
                background: "var(--card)",
                borderTop: "1px solid var(--line)",
            }}
        >
            {navItemsList.map(({ href, short, Icon }) => {
                const active = isActive(href);
                return (
                    <Link
                        key={href}
                        href={href}
                        onClick={() => setMenuOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className="focus-inset flex flex-col items-center justify-center gap-1"
                        style={{
                            fontSize: 12,
                            fontWeight: active ? 700 : 500,
                            color: active ? "var(--brand)" : "var(--ink2)",
                            boxShadow: active ? "inset 0 2px 0 var(--brand)" : "none",
                        }}
                    >
                        <Icon size={22} strokeWidth={active ? 2.4 : 1.8} aria-hidden />
                        {short}
                    </Link>
                );
            })}
        </nav>
        </>
    );
}
