import Link from "next/link";
import { useTranslations } from "next-intl";

const SPORTS = [
    { id: "football", href: "/leagues" },
    { id: "hockey", href: "/nhl" },
] as const;

/** Switches between the football leagues and the NHL section. */
export function SportToggle({ active }: { active: (typeof SPORTS)[number]["id"] }) {
    const t = useTranslations("sport");
    return (
        <nav
            aria-label={t("label")}
            style={{
                display: "inline-flex",
                gap: 4,
                background: "var(--paper)",
                padding: 3,
                borderRadius: "var(--r-sm)",
            }}
        >
            {SPORTS.map(({ id, href }) => {
                const current = id === active;
                return (
                    <Link
                        key={id}
                        href={href}
                        aria-current={current ? "page" : undefined}
                        className="tap"
                        style={{
                            padding: "5px 10px",
                            borderRadius: "var(--r-sm)",
                            background: current ? "var(--card)" : "transparent",
                            boxShadow: current ? "0 1px 2px rgba(0,0,0,.08)" : "none",
                            fontSize: 12,
                            fontWeight: current ? 600 : 500,
                            color: current ? "var(--ink)" : "var(--ink2)",
                        }}
                    >
                        {t(id)}
                    </Link>
                );
            })}
        </nav>
    );
}
