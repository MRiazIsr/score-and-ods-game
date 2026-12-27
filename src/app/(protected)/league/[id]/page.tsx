import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/app/actions/auth";
import { requireUser } from "@/app/lib/auth/requireUser";
import { publicUrl } from "@/app/lib/oauth/url";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import type { ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { channelLeagueOnSite, tableOnSite } from "@/app/server/services/channelPlay";
import { telegramConfig } from "@/app/server/telegram/config";
import { leagueEntries } from "@/app/server/services/leagueBoard";
import { leagueMarks, prizeSettings, prizeView, prizeWinners } from "@/app/server/services/prizes";
import { connectionOf } from "../../channels/connection";
import { GameChoice } from "./GameChoice";
import LeagueClient from "./LeagueClient";

type LeagueParams = { params: Promise<{ id: string }>; searchParams: Promise<{ period?: string | string[]; tournament?: string | string[] }> };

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

    const { period: raw, tournament: asked } = await searchParams;
    const period: ScoreBoardPeriod = raw === "week" || raw === "all" ? raw : "season";
    const tournaments = tournamentCodes(league.tournaments.map((x) => x.code));
    const shown = tournaments.find((code) => code === asked) ?? (tournaments.length === 1 ? tournaments[0] : "all");
    const { channel } = league;
    const channelSettings = telegramConfig() !== null;
    const [locale, hasWidgetPlayers] = await Promise.all([getLocale(), userRepository.hasWidgetPlayers(league.id)]);
    const board = async (period: ScoreBoardPeriod, shown: TournamentCode | "all") => {
        if (channel) return channelLeagueOnSite(league.id, me, period);
        // Thousands can come through a widget: too many for leagueEntries.
        if (hasWidgetPlayers) return { ...(await tableOnSite(league.id, me, period, new Date(), shown === "all" ? undefined : shown)), games: [] };
        const entries = await leagueEntries(shown === "all" ? tournaments : [shown], period, league.members.map((m) => m.userId));
        return { entries, below: null, players: entries.length, games: [] };
    };
    const [{ entries, below, players, games }, banned, prizes, settings, winners, marks] = await Promise.all([
        board(period, shown),
        league.ownerId === me ? privateLeagueRepository.bans(league.id, me) : [],
        prizeView(league.id, locale, me),
        league.ownerId === me ? prizeSettings(league.id) : null,
        league.ownerId === me ? prizeWinners(league.id, me, locale) : [],
        leagueMarks(league.id),
    ]);
    // Not by the shown table alone: from an empty week a player must get back to the season.
    const hasResults = entries.length > 0 || (await board("all", "all")).entries.length > 0;

    return (
        <LeagueClient
            league={{
                id: league.id,
                name: league.name,
                tournaments,
                avatar: league.avatarKey,
                banner: league.bannerKey,
                ownerId: league.ownerId,
                isPublic: league.isPublic,
                websites: league.widgetSites,
                memberCount: league._count.members,
                members: league.members.map(({ user }) => ({ id: user.id, name: user.tag || `@${user.username}` })),
            }}
            inviteUrl={publicUrl(`/j/${league.inviteCode}`).href}
            entries={entries}
            hasResults={hasResults}
            below={below}
            players={players}
            hasWidgetPlayers={hasWidgetPlayers}
            channel={channel && {
                state: connectionOf(channel),
                title: channel.chatTitle,
                username: channel.chatUsername,
                settings: channelSettings,
                games,
            }}
            gameChoice={channel && channelSettings && league.ownerId === me && <GameChoice leagueId={league.id} ownerId={me} />}
            banned={banned}
            prizes={prizes}
            prizeSettings={settings}
            winners={winners}
            marks={marks}
            shown={shown}
            canUpload={isPictureStorageConfigured()}
            period={period}
            me={me}
        />
    );
}
