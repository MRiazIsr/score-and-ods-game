import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { mondayOf, nhlToday } from "@/app/server/services/nhlWeek";
import { scoreboardEntries, type ScoreboardRow } from "@/app/server/services/scoreboardEntries";

export const generateMetadata = pageTitle("nhl.tableTitle");

async function rowsOf(season: number, thisWeek: boolean): Promise<ScoreboardRow[]> {
    if (!thisWeek) return nhlRepository.scoreboardRows(season);
    const monday = mondayOf(nhlToday());
    const week = (await nhlRepository.weeks(season)).find((w) => w.start === monday);
    return week ? nhlRepository.scoreboardRows(season, week.week) : []; // no games this week
}

export default async function NhlScoreboardPage({ searchParams }: { searchParams: Promise<{ period?: string | string[] }> }) {
    const session = await requireUser();
    const [t, { period }, season] = await Promise.all([getTranslations(), searchParams, nhlRepository.currentSeason()]);
    if (season === null) return <EmptyState text={t("nhl.noGames")} />;

    const thisWeek = period === "week";
    const [rows, users] = await Promise.all([rowsOf(season, thisWeek), userRepository.findAllForLeaderboard(undefined, { siteOnly: true })]);

    return (
        <section style={{ display: "grid", gap: 20 }}>
            <LinkTabs
                ariaLabel={t("aria.period")}
                items={[
                    { href: "/nhl/scoreboard?period=week", label: t("time.week"), active: thisWeek },
                    { href: "/nhl/scoreboard", label: t("time.season"), active: !thisWeek },
                ]}
            />
            <ScoreBoardTable data={{ entries: scoreboardEntries(rows, users) }} currentUserId={session.user.userId} />
        </section>
    );
}
