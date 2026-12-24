"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";

const PAGES = [
    { href: "/nhl", key: "games" },
    { href: "/nhl/bets", key: "bets" },
    { href: "/nhl/scoreboard", key: "scoreboard" },
] as const;

export function NhlTabs() {
    const t = useTranslations("nhl.tab");
    const pathname = usePathname();
    return <LinkTabs ariaLabel={t("label")} items={PAGES.map(({ href, key }) => ({ href, label: t(key), active: pathname === href }))} />;
}
