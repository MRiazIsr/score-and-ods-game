"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";

/** For the owner: the league itself, the channel of a league that is played in Telegram, and the widget for a website. */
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
