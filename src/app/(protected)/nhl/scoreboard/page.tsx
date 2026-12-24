import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { nhlEntries } from "@/app/server/services/leagueBoard";

export const generateMetadata = pageTitle("nhl.tableTitle");

export default async function NhlScoreboardPage({ searchParams }: { searchParams: Promise<{ period?: string | string[] }> }) {
    const session = await requireUser();
    const [t, { period }, season] = await Promise.all([getTranslations(), searchParams, nhlRepository.currentSeason()]);
    if (season === null) return <EmptyState text={t("nhl.noGames")} />;

    const thisWeek = period === "week";
    const entries = await nhlEntries(thisWeek ? "week" : "season");

    return (
        <section style={{ display: "grid", gap: 20 }}>
            <LinkTabs
                ariaLabel={t("aria.period")}
                items={[
                    { href: "/nhl/scoreboard?period=week", label: t("time.week"), active: thisWeek },
                    { href: "/nhl/scoreboard", label: t("time.season"), active: !thisWeek },
                ]}
            />
            <ScoreBoardTable data={{ entries }} currentUserId={session.user.userId} />
        </section>
    );
}
