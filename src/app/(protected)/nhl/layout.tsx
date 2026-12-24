import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { SportToggle } from "@/app/client/components/stadium/SportToggle";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { NhlTabs } from "./NhlTabs";

const NHL = { code: "NHL", emblem: TOURNAMENTS.NHL.emblem };

export default async function NhlLayout({ children }: { children: ReactNode }) {
    const t = await getTranslations("nhl");
    return (
        // The width and the top are those of the leagues page, so the switch stays in place.
        <div className="mx-auto w-full max-w-[1200px] px-4 pb-12 pt-6 md:px-6" style={{ display: "grid", gap: 20 }}>
            <div>
                <SportToggle active="hockey" />
            </div>
            <PageHead eyebrow={t("label")} title={t("heading")} text={t("subheading")} league={NHL}>
                <NhlTabs />
            </PageHead>
            {children}
        </div>
    );
}
