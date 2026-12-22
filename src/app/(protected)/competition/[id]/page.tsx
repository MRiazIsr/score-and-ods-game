import { notFound } from 'next/navigation';
import { requireUser } from "@/app/lib/auth/requireUser";
import MatchesClient from './matchesClient';
import { getAllMatchTabs, getCompetitionData } from "@/app/actions/competitions";

export default async function CompetitionPage({ params }: {params: Promise<{ id: string }>}) {
    const { id } = await params;
    await requireUser();

    const competitionId = Number(id);
    if (Number.isNaN(competitionId)) notFound();

    const competition = await getCompetitionData(competitionId);
    if (!competition) notFound();
    const matchTabs = await getAllMatchTabs(competitionId);

    return <MatchesClient competition={competition} matchTabs={matchTabs} />;
}
