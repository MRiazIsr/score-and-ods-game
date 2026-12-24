import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MatchDetailClient from "@/app/(protected)/match/[id]/matchDetailClient";
import { getSession } from "@/app/actions/auth";
import { requireUser } from "@/app/lib/auth/requireUser";
import { feedRepository } from "@/app/server/db/repositories/feedRepository";
import { getNhlGamePage } from "@/app/server/services/nhlGamePage";

// In its own route group: the layout of the NHL pages has a heading and tabs that do not belong here.

type GameParams = { params: Promise<{ id: string }> };

const findGame = cache(async (id: string, userId: string) =>
    /^\d{1,10}$/.test(id) && Number(id) <= 2_147_483_647 ? getNhlGamePage(Number(id), userId) : null, // the column is a 32-bit integer
);

export async function generateMetadata({ params }: GameParams): Promise<Metadata> {
    const session = await getSession();
    const page = session.isLoggedIn ? await findGame((await params).id, session.user.userId) : null;
    return page ? { title: `${page.match.homeTeam.name} – ${page.match.awayTeam.name}` } : {};
}

export default async function NhlGameDetailPage({ params }: GameParams) {
    const { userId } = (await requireUser()).user;
    const [page, prefs] = await Promise.all([findGame((await params).id, userId), feedRepository.getPrefs(userId)]);
    if (!page) notFound();
    return <MatchDetailClient sport="hockey" prefs={prefs} {...page} />;
}
