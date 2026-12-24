import type { Metadata } from "next";
import { notFound } from 'next/navigation';
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { requireUser } from "@/app/lib/auth/requireUser";
import MatchesClient from './matchesClient';
import { getAllMatchTabs, getCompetitionData } from "@/app/actions/competitions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const id = Number((await params).id);
    const competition = Number.isInteger(id) ? await competitionRepository.findById(id) : null;
    return { title: competition?.name };
}

export default async function CompetitionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
    const { id } = await params;
    await requireUser();

    const competitionId = Number(id);
    if (Number.isNaN(competitionId)) notFound();

    const competition = await getCompetitionData(competitionId);
    if (!competition) notFound();
    const matchTabs = await getAllMatchTabs(competitionId);

    return <MatchesClient competition={competition} matchTabs={matchTabs} askedTab={String((await searchParams).tab)} />;
}
