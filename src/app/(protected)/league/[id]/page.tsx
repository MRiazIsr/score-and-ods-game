import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSession } from "@/app/actions/auth";
import { requireUser } from "@/app/lib/auth/requireUser";
import { publicUrl } from "@/app/lib/oauth/url";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import type { ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { CompetitionsService } from "@/app/server/services/auth/CompetitionsService";
import LeagueClient from "./LeagueClient";

type LeagueParams = { params: Promise<{ id: string }>; searchParams: Promise<{ period?: string | string[] }> };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const findLeague = cache(async (id: string, userId: string) =>
    UUID.test(id) ? privateLeagueRepository.findForMember(id, userId) : null,
);

export async function generateMetadata({ params }: LeagueParams): Promise<Metadata> {
    const session = await getSession();
    const league = session.isLoggedIn ? await findLeague((await params).id, session.user.userId) : null;
    return league ? { title: league.name } : {};
}

export default async function LeaguePage({ params, searchParams }: LeagueParams) {
    const session = await requireUser();
    const me = session.user.userId;
    const league = await findLeague((await params).id, me);
    if (!league) notFound();

    const { period: raw } = await searchParams;
    const period: ScoreBoardPeriod = raw === "week" || raw === "all" ? raw : "season";
    const board = await new CompetitionsService().getScoreBoardData(
        league.competitionId,
        period,
        league.members.map((m) => m.userId),
    );

    return (
        <LeagueClient
            league={{
                id: league.id,
                name: league.name,
                competition: league.competition.name,
                identity: { code: league.competition.code, emblem: league.competition.emblemUrl ?? "" },
                ownerId: league.ownerId,
                members: league.members.map(({ user }) => ({ id: user.id, name: user.tag || `@${user.username}` })),
            }}
            inviteUrl={publicUrl(`/j/${league.inviteCode}`).href}
            board={board}
            period={period}
            me={me}
        />
    );
}
