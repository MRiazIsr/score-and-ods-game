"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Chip } from "./Chip";

/** Private leagues do not exist yet: say so and point to what already works. */
export function LeaguesSidebar() {
    const t = useTranslations();
    return (
        <div
            style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                padding: 16,
            }}
        >
            <div className="flex items-center justify-between gap-2">
                <span className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>
                    {t("sidebar.friendLeagues")}
                </span>
                <Chip tone="brand">{t("common.soon")}</Chip>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.5, color: "var(--ink2)", marginTop: 8 }}>
                {t("sidebar.friendLeaguesText")}
            </p>
            <Link
                href="/scoreboard"
                className="tap inline-block"
                style={{ marginTop: 6, padding: "8px 0", fontSize: 14, fontWeight: 700, color: "var(--brand)" }}
            >
                {t("sidebar.openLeaderboard")}
            </Link>
        </div>
    );
}
