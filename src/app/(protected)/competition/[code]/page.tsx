import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MatchDays } from "@/app/client/components/stadium/MatchDays";
import { RoundStrip } from "@/app/client/components/stadium/RoundStrip";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { requireUser } from "@/app/lib/auth/requireUser";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { getRoundPage } from "@/app/server/services/tournamentRounds";
import { findTournament, type TournamentParams } from "./findTournament";

export async function generateMetadata(props: TournamentParams): Promise<Metadata> {
    return { title: TOURNAMENTS[await findTournament(props)].name };
}

export default async function TournamentPage({ params, searchParams }: TournamentParams & { searchParams: Promise<{ tab?: string | string[] }> }) {
    const { userId } = (await requireUser()).user;
    const [code, { tab }, t] = await Promise.all([findTournament({ params }), searchParams, getTranslations()]);
    const page = await getRoundPage(code, userId, String(tab));
    if (!page) return <EmptyState text={t("tournament.noMatches")} />;

    const { matches, ...rounds } = page;
    return (
        <>
            <p className="text-sm text-ink2">{t(`sport.${TOURNAMENTS[code].sport}.rule`)}</p>
            <RoundStrip path={`/competition/${code}`} {...rounds} />
            {matches.length ? <MatchDays key={rounds.selected.key} matches={matches} /> : <EmptyState text={t("competition.noFixtures")} />}
        </>
    );
}
