import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BetsIntro, TournamentBoard } from "@/app/client/components/bets/TournamentBoard";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { requireUser } from "@/app/lib/auth/requireUser";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { getTournamentBets } from "@/app/server/services/tournamentBets";
import { findTournament, type TournamentParams } from "../findTournament";

export async function generateMetadata(props: TournamentParams): Promise<Metadata> {
    const [code, t] = await Promise.all([findTournament(props), getTranslations("tournament.title")]);
    return { title: t("bets", { name: TOURNAMENTS[code].name }) };
}

export default async function TournamentBetsPage(props: TournamentParams) {
    const { userId } = (await requireUser()).user;
    const [code, t] = await Promise.all([findTournament(props), getTranslations("tournament")]);
    const bets = await getTournamentBets(code, userId);
    if (!bets) return <EmptyState text={t("noMatches")} />;
    return (
        <>
            <p className="text-sm text-ink2"><BetsIntro code={code} /></p>
            <TournamentBoard code={code} bets={bets} currentUserId={userId} />
        </>
    );
}
