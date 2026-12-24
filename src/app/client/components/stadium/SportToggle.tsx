import Link from "next/link";
import { useTranslations } from "next-intl";

/** On the football leagues page: the way to the NHL section. */
export function SportToggle() {
    const t = useTranslations("sport");
    const pill = {
        padding: "5px 10px",
        borderRadius: "var(--r-sm)",
        fontSize: 12,
        display: "inline-flex",
        alignItems: "center",
    } as const;

    return (
        <div
            style={{
                display: "inline-flex",
                gap: 4,
                background: "var(--paper)",
                padding: 3,
                borderRadius: "var(--r-sm)",
            }}
        >
            <span
                aria-current="page"
                style={{ ...pill, background: "var(--card)", boxShadow: "0 1px 2px rgba(0,0,0,.08)", fontWeight: 600, color: "var(--ink)" }}
            >
                {t("football")}
            </span>
            <Link href="/nhl" className="tap" style={{ ...pill, fontWeight: 500, color: "var(--ink2)" }}>
                {t("hockey")}
            </Link>
        </div>
    );
}
