import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LinkTabs } from "@/app/client/components/ui/LinkTabs";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import { ScoringLegend } from "@/app/client/components/ui/ScoringLegend";
import { requireUser } from "@/app/lib/auth/requireUser";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { tournamentEntries } from "@/app/server/services/leagueBoard";
import { findTournament, type TournamentParams } from "../findTournament";

const PERIODS = [["week", "time.week"], ["season", "time.season"], ["all", "time.allTime"]] as const;

export async function generateMetadata(props: TournamentParams): Promise<Metadata> {
    const [code, t] = await Promise.all([findTournament(props), getTranslations("tournament.title")]);
    return { title: t("scoreboard", { name: TOURNAMENTS[code].name }) };
}

export default async function TournamentTablePage({ params, searchParams }: TournamentParams & { searchParams: Promise<{ period?: string | string[] }> }) {
    const { userId } = (await requireUser()).user;
    const [code, { period: asked }, t] = await Promise.all([findTournament({ params }), searchParams, getTranslations()]);
    const path = `/competition/${code}/scoreboard`;
    const period = PERIODS.find(([id]) => id === asked)?.[0] ?? "season";
    return (
        <>
            <p className="text-sm text-ink2">{t(`sport.${TOURNAMENTS[code].sport}.rule`)}</p>
            <ScoringLegend />
            <ScoreBoardTable
                data={{ entries: await tournamentEntries(code, period) }}
                currentUserId={userId}
                controls={
                    <LinkTabs
                        ariaLabel={t("aria.period")}
                        items={PERIODS.map(([id, label]) => ({ href: id === "season" ? path : `${path}?period=${id}`, label: t(label), active: id === period }))}
                    />
                }
            />
        </>
    );
}
