"use client";

import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { ROUND_BUDGET, SEASON_BUDGET } from "@/app/server/services/betBank";
import { NhlTabs } from "./NhlTabs";

const NHL = { code: "NHL", emblem: TOURNAMENTS.NHL.emblem };

/** The bets have a heading of their own: "regulation time counts" is not true for a total. */
export function NhlHead() {
    const t = useTranslations("nhl");
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const bets = usePathname() === "/nhl/bets";
    const coins = { season: SEASON_BUDGET.toLocaleString(tag), round: ROUND_BUDGET.toLocaleString(tag) };
    return (
        <PageHead
            eyebrow={t("label")}
            title={t(bets ? "bets.heading" : "heading")}
            text={bets ? t("bets.intro", coins) : t("subheading")}
            league={NHL}
        >
            <NhlTabs />
        </PageHead>
    );
}
