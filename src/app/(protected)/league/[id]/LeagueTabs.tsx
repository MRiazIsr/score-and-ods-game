import { useTranslations } from "next-intl";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";

/** For the owner: the league itself, the channel of a league that is played in Telegram, and the widget for a website. */
export function LeagueTabs({ id, active, telegram }: { id: string; active: "league" | "telegram" | "widget"; telegram: boolean }) {
    const t = useTranslations("privateLeague.tab");
    return (
        <LinkTabs
            ariaLabel={t("label")}
            items={[
                { href: `/league/${id}`, label: t("league"), active: active === "league" },
                ...(telegram ? [{ href: `/league/${id}/telegram`, label: t("telegram"), active: active === "telegram" }] : []),
                { href: `/league/${id}/widget`, label: t("widget"), active: active === "widget" },
            ]}
        />
    );
}
