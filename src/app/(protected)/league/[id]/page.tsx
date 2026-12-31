import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { requireUser } from "@/app/lib/auth/requireUser";
import { publicUrl } from "@/app/lib/oauth/url";
import { gameModeOf, privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import type { ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { standardRules } from "@/app/server/modules/scoring";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { channelLeagueOnSite, chosenGames, tableOnSite } from "@/app/server/modules/leagues/view";
import { leagueMarks, prizeSettings, prizeView, prizeWinners } from "@/app/server/services/prizes";
import { connectionOf } from "./telegram/connection";
import { findLeague } from "./findLeague";
import { GameChoice } from "./GameChoice";
import LeagueClient from "./LeagueClient";

type LeagueParams = { params: Promise<{ id: string }>; searchParams: Promise<{ period?: string | string[]; tournament?: string | string[] }> };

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
    const [locale, hasWidgetPlayers] = await Promise.all([getLocale(), userRepository.hasWidgetPlayers(league.id)]);
    // Under a tag stands the username, but not next to the names of a widget.
    const usernames = new Map(hasWidgetPlayers ? [] : league.members.flatMap(({ user }) => (user.tag ? [[user.id, user.username] as const] : [])));
    // Null: every match of the tournaments counts.
    const chosen = !channel && league.chosenFrom ? chosenGames({ id: league.id, tournaments }, me) : null;
    const board = async (period: ScoreBoardPeriod, shown: TournamentCode | "all") => {
        const only = shown === "all" ? undefined : shown;
        if (channel) return channelLeagueOnSite({ id: league.id, tournaments }, me, period, new Date(), only);
        const table = await tableOnSite(league.id, me, period, new Date(), only);
        return { ...table, entries: table.entries.map((e) => ({ ...e, userName: usernames.get(e.userId) ?? "" })), games: await chosen };
    };
    const [{ entries, below, games }, banned, prizes, settings, winners, marks] = await Promise.all([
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
                ownerId: league.ownerId,
                isPublic: league.isPublic,
                wasInTelegram: league.wasInTelegram,
                rules: league.rules.points,
                ownRules: league.rules !== standardRules,
                websites: league.widgetSites,
                memberCount: league._count.members,
                members: league.members.map(({ user }) => ({ id: user.id, name: user.tag || `@${user.username}` })),
            }}
            inviteUrl={publicUrl(`/j/${league.inviteCode}`).href}
            entries={entries}
            hasResults={hasResults}
            below={below}
            hasWidgetPlayers={hasWidgetPlayers}
            channel={channel && {
                state: connectionOf(channel),
                title: channel.chatTitle,
                username: channel.chatUsername,
            }}
            games={games}
            gameChoice={league.ownerId === me && <GameChoice leagueId={league.id} tournaments={tournaments} mode={gameModeOf(league)} channel={channel} />}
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
