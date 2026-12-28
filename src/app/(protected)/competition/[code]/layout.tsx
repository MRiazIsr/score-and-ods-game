import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { findTournament, type TournamentParams } from "./findTournament";
import { TournamentTabs } from "./TournamentTabs";

/** The top of a tournament is here and not in the tabs: it stays as it is when another tab is opened. */
export default async function TournamentLayout({ children, params }: TournamentParams & { children: ReactNode }) {
    const code = await findTournament({ params });
    const t = await getTranslations("privateLeague");
    return (
        <div className="mx-auto grid w-full max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <PageHead
                eyebrow={
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {t("back")}
                    </Link>
                }
                title={TOURNAMENTS[code].name}
                league={code}
            >
                <TournamentTabs code={code} />
            </PageHead>
            {children}
        </div>
    );
}
