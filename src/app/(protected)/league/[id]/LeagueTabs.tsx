"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";

/** For the owner: the league itself, its Telegram channel and the widget for a website. `telegram`: the bot is set up. */
export function LeagueTabs({ id, telegram }: { id: string; telegram: boolean }) {
    const t = useTranslations("privateLeague.tab");
    const pathname = usePathname();
    const pages = [
        { href: `/league/${id}`, label: t("league") },
        ...(telegram ? [{ href: `/league/${id}/telegram`, label: t("telegram") }] : []),
        { href: `/league/${id}/widget`, label: t("widget") },
    ];
    return <LinkTabs ariaLabel={t("label")} items={pages.map((page) => ({ ...page, active: pathname === page.href }))} />;
}
