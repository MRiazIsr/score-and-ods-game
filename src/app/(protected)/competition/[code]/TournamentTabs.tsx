"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";

const PAGES = [["", "matches"], ["/bets", "bets"], ["/scoreboard", "scoreboard"]] as const;

export function TournamentTabs({ code }: { code: TournamentCode }) {
    const t = useTranslations("tournament.tab");
    const pathname = usePathname();
    const items = PAGES.map(([page, key]) => ({ href: `/competition/${code}${page}`, label: t(key) }));
    return <LinkTabs ariaLabel={t("label")} items={items.map((item) => ({ ...item, active: pathname === item.href }))} />;
}
