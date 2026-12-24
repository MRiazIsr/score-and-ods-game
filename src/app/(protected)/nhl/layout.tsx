import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { NhlTabs } from "./NhlTabs";

export default async function NhlLayout({ children }: { children: ReactNode }) {
    const t = await getTranslations("nhl");
    return (
        <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8" style={{ display: "grid", gap: 24 }}>
            <PageHead eyebrow={t("label")} title={t("heading")} text={t("subheading")}>
                <NhlTabs />
            </PageHead>
            {children}
        </div>
    );
}
