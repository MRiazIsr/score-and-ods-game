import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/app/actions/auth";
import { LeagueBand } from "@/app/client/components/leagues/LeagueBand";
import { OwnerLeagueBand } from "@/app/client/components/leagues/LeaguePictures";
import { requireUser } from "@/app/lib/auth/requireUser";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { sportOf, tournamentCodes } from "@/app/server/modules/leagues/tournaments";
import { peopleIn } from "@/app/server/services/friendLeagues";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import { findLeague } from "./findLeague";
import { LeagueTabs } from "./LeagueTabs";

type LeagueParams = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: LeagueParams): Promise<Metadata> {
    const session = await getSession();
    const league = session.isLoggedIn ? await findLeague((await params).id, session.user.userId) : null;
    return league ? { title: league.name } : {};
}

/** The top of the league is here and not in the tabs: it stays as it is when another tab is opened. */
export default async function LeagueLayout({ children, params }: LeagueParams & { children: ReactNode }) {
    const session = await requireUser();
    const league = await findLeague((await params).id, session.user.userId);
    if (!league) notFound();

    const { id, channel } = league;
    const isOwner = league.ownerId === session.user.userId;
    const tournaments = tournamentCodes(league.tournaments.map((x) => x.code));
    const [t, people, fromWidget] = await Promise.all([
        getTranslations("privateLeague"),
        peopleIn(league),
        channel ? 0 : userRepository.widgetPlayerCount(id), // peopleIn has them for a channel
    ]);
    const Band = isOwner && isPictureStorageConfigured() ? OwnerLeagueBand : LeagueBand;

    return (
        <div data-sport={sportOf(tournaments)} className="mx-auto grid w-full max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <Band
                leagueId={id}
                heading="h1"
                eyebrow={
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {t("back")}
                    </Link>
                }
                name={league.name}
                text={t(channel || fromWidget ? "channel.playing" : "members", { count: people + fromWidget })}
                tournaments={tournaments}
                avatar={league.avatarKey}
                banner={league.bannerKey}
            />
            {isOwner && <LeagueTabs id={id} telegram={!!channel && telegramConfig() !== null} />}
            {children}
        </div>
    );
}
