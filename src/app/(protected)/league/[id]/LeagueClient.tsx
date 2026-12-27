"use client";

import { useOptimistic, useTransition, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { banLeagueMember, deleteLeague, leaveLeague, removeLeagueMember, replaceLeagueInvite, renameLeague, setLeaguePublic, setLeagueTournaments, unbanLeagueMember } from "@/app/actions/leagues";
import { InviteBox } from "@/app/client/components/leagues/InviteBox";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { SaveForm } from "@/app/client/components/leagues/SaveForm";
import { PeriodToggle } from "@/app/client/components/ui/PeriodToggle";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import type { ScoreBoardEntry, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { LeagueBand } from "@/app/client/components/leagues/LeagueBand";
import { OwnerLeagueBand } from "@/app/client/components/leagues/LeaguePictures";
import { PublicPicker } from "@/app/client/components/leagues/PublicPicker";
import { TournamentPicker } from "@/app/client/components/leagues/TournamentPicker";
import { buttonClass } from "@/app/client/components/ui/Button";
import { Input } from "@/app/client/components/ui/Input";
import { Segmented } from "@/app/client/components/ui/Segmented";
import type { NhlGameView } from "@/app/server/services/nhlGames";
import type { Marks, PrizeSettings as PrizeSettingsData, PrizeView, PrizeWinner } from "@/app/server/services/prizes";
import { PrizeBoard } from "@/app/client/components/leagues/PrizeBoard";
import { LeagueTabs } from "./LeagueTabs";
import { PrizeSettings } from "./PrizeSettings";
import { PrizeWinners } from "./PrizeWinners";
import type { Connection } from "../../channels/connection";
import { NhlGameList } from "../../nhl/NhlGameList";
import { LEAGUE_NAME_MAX } from "@/app/lib/leagueName";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

interface ChannelSide {
    state: Connection;
    title: string | null;
    username: string | null;
    /** The tab with the settings can be opened. */
    settings: boolean;
    /** Posted games that can still be predicted. */
    games: NhlGameView[];
}

interface LeagueClientProps {
    league: { id: string; name: string; tournaments: TournamentCode[]; avatar: string | null; banner: string | null; ownerId: string; isPublic: boolean; memberCount: number; /** That show the table to everybody, in the widget. */ websites: string[]; members: { id: string; name: string }[] };
    inviteUrl: string;
    entries: ScoreBoardEntry[];
    /** Some table of the league has rows, if not this one: there is something to choose. */
    hasResults: boolean;
    /** The own row when it is below the table. */
    below: { place: number; points: number } | null;
    /** From Telegram, from the widget and from the site together. */
    players: number;
    /** Some came through the widget. They are no members, and they go with the league. */
    hasWidgetPlayers: boolean;
    /** Of a league that is played in a Telegram channel. */
    channel: ChannelSide | null;
    /** For the owner of such a league: which games the bot posts. */
    gameChoice: ReactNode;
    /** Those who cannot come back. Only the owner gets them. */
    banned: { userId: string; name: string }[];
    /** The running prizes, and for the owner what can be changed. */
    prizes: PrizeView;
    prizeSettings: PrizeSettingsData | null;
    /** For the owner: everyone who has won, and whether the prize is handed over. */
    winners: PrizeWinner[];
    /** Cups and candies, by user id. */
    marks: Record<string, Marks>;
    /** The tournament of the table, or the sum of all. */
    shown: TournamentCode | "all";
    period: ScoreBoardPeriod;
    /** The storage for pictures is set up. */
    canUpload: boolean;
    me: string;
}

export default function LeagueClient({ league, inviteUrl, entries, hasResults, below, players, hasWidgetPlayers, channel, gameChoice, banned, prizes, prizeSettings, winners, marks, shown, period, canUpload, me }: LeagueClientProps) {
    const tPrizes = useTranslations("prizes");
    const t = useTranslations("privateLeague");
    const tConnect = useTranslations("channels.connect");
    const router = useRouter();
    const [loading, start] = useTransition();
    const [view, setView] = useOptimistic({ period, shown });
    const isOwner = league.ownerId === me;

    const change = (part: Partial<typeof view>) =>
        start(() => {
            const next = { ...view, ...part };
            setView(next);
            const query = new URLSearchParams();
            if (next.shown !== "all") query.set("tournament", next.shown);
            if (next.period !== "season") query.set("period", next.period);
            router.replace(`/league/${league.id}${query.size ? `?${query}` : ""}`, { scroll: false });
        });

    const band: ComponentProps<typeof LeagueBand> = {
        heading: "h1",
        eyebrow: (
            <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                {t("back")}
            </Link>
        ),
        name: league.name,
        text: channel || hasWidgetPlayers ? t("channel.playing", { count: players }) : t("members", { count: league.members.length }),
        tournaments: league.tournaments,
        avatar: league.avatar,
        banner: league.banner,
    };

    return (
        // One tournament puts the page into its colors, the sum of all is neutral.
        <div
            data-league={view.shown === "all" ? undefined : view.shown}
            className="mx-auto grid w-full max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-12 pt-6 sm:px-6 md:pt-8"
        >
            {isOwner && canUpload ? <OwnerLeagueBand leagueId={league.id} {...band} /> : <LeagueBand {...band} />}
            {isOwner && <LeagueTabs id={league.id} active="league" telegram={!!channel?.settings} />}
            {gameChoice}

            {league.members.length === 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            {channel && (
                <section aria-labelledby="channel-heading" className="card p-4">
                    <h2 id="channel-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{t("channel.heading")}</h2>
                    <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 6, overflowWrap: "anywhere" }}>
                        {tConnect(channel.state, { channel: channel.title ?? "" })}
                    </p>
                    <div className="flex flex-wrap gap-2 [&:not(:empty)]:mt-3">
                        {channel.state === "connected" && channel.username && (
                            <a href={`https://t.me/${channel.username}`} target="_blank" rel="noreferrer" className={buttonClass({ variant: "outline", size: "sm" })}>
                                {t("channel.open")}
                            </a>
                        )}
                    </div>
                </section>
            )}

            <div aria-busy={loading} style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s" }}>
                <ScoreBoardTable
                    data={{ entries }}
                    currentUserId={me}
                    marks={marks}
                    controls={hasResults && (
                        <>
                            {league.tournaments.length > 1 && (
                                <Segmented
                                    ariaLabel={t("tournaments")}
                                    value={view.shown}
                                    onChange={(id) => change({ shown: id })}
                                    options={[{ id: "all" as const, label: t("allTournaments") }, ...league.tournaments.map((code) => ({ id: code, label: TOURNAMENTS[code].name }))]}
                                />
                            )}
                            <PeriodToggle value={view.period} onChange={(id) => change({ period: id })} />
                        </>
                    )}
                />
                <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 10 }}>
                    {below && <strong className="block text-ink">{t("channel.below", below)}</strong>}
                    {t(channel ? "channel.scoringNote" : hasWidgetPlayers ? "widget.scoringNote" : "scoringNote")}
                    {view.shown === "all" && ` ${t("sumNote")}`}
                    {view.shown === "all" && league.tournaments.includes("NHL") && ` ${t("sumNoteNhl")}`}
                    {league.websites.length > 0 && ` ${t("widget.shownOn", { count: league.websites.length, sites: league.websites.join(", ") })}`}
                </p>
            </div>

            {(prizes.periods.length > 0 || prizes.winners.length > 0 || prizes.won.length > 0) && (
                <section aria-labelledby="prizes-heading" className="grid gap-3">
                    <h2 id="prizes-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{tPrizes("heading")}</h2>
                    <PrizeBoard view={prizes} />
                </section>
            )}

            {channel && (
                <section>
                    <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{t("channel.games")}</h2>
                    <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, margin: "4px 0 14px" }}>{t(channel.games.length ? "channel.gamesText" : "channel.noGames")}</p>
                    <NhlGameList games={channel.games} />
                </section>
            )}

            {league.members.length > 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            <section aria-labelledby="manage-heading" className="card p-4">
                <h2 id="manage-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>
                    {isOwner ? t("manage") : t("membership")}
                </h2>
                {isOwner ? (
                    <div className="grid gap-4" style={{ marginTop: 12 }}>
                        <SaveForm save={(form) => renameLeague(league.id, String(form.get("name")))} button={t("saveName")} saved={t("nameSaved")}>
                            <Input
                                key={league.name} // shows the name as it was saved
                                id="league-name"
                                name="name"
                                type="text"
                                label={t("name")}
                                placeHolder={t("namePlaceholder")}
                                hint={t("nameHint", { max: LEAGUE_NAME_MAX })}
                                value={league.name}
                                autoComplete="off"
                                required
                            />
                        </SaveForm>
                        {!channel && <SaveForm
                            save={(form) => setLeagueTournaments(league.id, form.getAll("tournaments").map(String))}
                            button={t("saveTournaments")}
                            saved={t("tournamentsSaved")}
                        >
                            <TournamentPicker ticked={league.tournaments} />
                        </SaveForm>}
                        <SaveForm save={(form) => setLeaguePublic(league.id, form.has("public"))} button={t("savePublic")} saved={t("publicSaved")}>
                            <PublicPicker ticked={league.isPublic} />
                        </SaveForm>
                        {prizeSettings && <PrizeSettings leagueId={league.id} settings={prizeSettings} canUpload={canUpload} />}
                        {winners.length > 0 && <PrizeWinners leagueId={league.id} winners={winners} />}
                        {league.memberCount > league.members.length && (
                            <p className="text-ink2" style={{ fontSize: 13 }}>{t("channel.newest", { shown: league.members.length, count: league.memberCount })}</p>
                        )}
                        {league.members.length > 1 && (
                            <ul>
                                {league.members.filter((m) => m.id !== me).map((m, i) => (
                                    <li
                                        key={m.id}
                                        className="flex flex-wrap items-center justify-between gap-2"
                                        style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line-soft)" : "none" }}
                                    >
                                        <span style={{ fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" }}>{m.name}</span>
                                        <div className="flex flex-wrap gap-2">
                                            <LeagueAction
                                                label={t("remove")}
                                                ariaLabel={t("removeName", { name: m.name })}
                                                question={t(league.isPublic ? "removeQuestionPublic" : "removeQuestion", { name: m.name })}
                                                confirm={t("remove")}
                                                action={() => removeLeagueMember(league.id, m.id)}
                                            />
                                            <LeagueAction
                                                label={t("ban")}
                                                ariaLabel={t("banName", { name: m.name })}
                                                question={t("banQuestion", { name: m.name })}
                                                confirm={t("ban")}
                                                action={() => banLeagueMember(league.id, m.id)}
                                            />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {banned.length > 0 && (
                            <section aria-labelledby="banned-heading">
                                <h3 id="banned-heading" style={{ fontSize: 14, fontWeight: 700 }}>{t("banned")}</h3>
                                <ul>
                                    {banned.map((b, i) => (
                                        <li
                                            key={b.userId}
                                            className="flex flex-wrap items-center justify-between gap-2"
                                            style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line-soft)" : "none" }}
                                        >
                                            <span style={{ fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" }}>{b.name}</span>
                                            <LeagueAction
                                                label={t("unban")}
                                                ariaLabel={t("unbanName", { name: b.name })}
                                                question={t("unbanQuestion", { name: b.name })}
                                                confirm={t("unban")}
                                                action={() => unbanLeagueMember(league.id, b.userId)}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        <div className="flex flex-wrap gap-3">
                            <LeagueAction
                                label={t("replaceLink")}
                                question={t("replaceQuestion")}
                                confirm={t("replaceConfirm")}
                                action={() => replaceLeagueInvite(league.id)}
                            />
                            <LeagueAction
                                label={t("delete")}
                                question={t(channel ? "channel.deleteQuestion" : "deleteQuestion") + (hasWidgetPlayers ? ` ${t("widget.deleteQuestion")}` : "")}
                                confirm={t("delete")}
                                action={() => deleteLeague(league.id)}
                            />
                        </div>
                    </div>
                ) : (
                    <div style={{ marginTop: 12 }}>
                        <LeagueAction
                            label={t("leave")}
                            question={t("leaveQuestion")}
                            confirm={t("leave")}
                            action={() => leaveLeague(league.id)}
                        />
                    </div>
                )}
            </section>
        </div>
    );
}
