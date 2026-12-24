import { useTranslations } from "next-intl";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";

/** For the owner of a league that is played in a Telegram channel: the league itself, and everything about the channel. */
export function LeagueTabs({ id, active }: { id: string; active: "league" | "telegram" }) {
    const t = useTranslations("privateLeague.tab");
    return (
        <LinkTabs
            ariaLabel={t("label")}
            items={[
                { href: `/league/${id}`, label: t("league"), active: active === "league" },
                { href: `/league/${id}/telegram`, label: t("telegram"), active: active === "telegram" },
            ]}
        />
    );
}
