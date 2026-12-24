"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { banLeagueMember, deleteLeague, leaveLeague, removeLeagueMember, replaceLeagueInvite, renameLeague, setLeaguePublic, setLeagueTournaments, unbanLeagueMember, type LeagueActionState } from "@/app/actions/leagues";
import { InviteBox } from "@/app/client/components/leagues/InviteBox";
import { isFocusLost } from "@/app/client/lib/focus";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { PeriodToggle } from "@/app/client/components/ui/PeriodToggle";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import type { ScoreBoardEntry, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { LeagueBand } from "@/app/client/components/leagues/LeagueBand";
import { LeaguePictures } from "@/app/client/components/leagues/LeaguePictures";
import { PublicPicker } from "@/app/client/components/leagues/PublicPicker";
import { TournamentPicker } from "@/app/client/components/leagues/TournamentPicker";
import { Button, buttonClass, ButtonLink } from "@/app/client/components/ui/Button";
import { Input } from "@/app/client/components/ui/Input";
import { Segmented } from "@/app/client/components/ui/Segmented";
import type { NhlGameView } from "@/app/server/services/nhlGames";
import type { Connection } from "../../channels/connection";
import { NhlGameList } from "../../nhl/NhlGameList";
import { LEAGUE_NAME_MAX } from "@/app/lib/leagueName";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

interface ChannelSide {
    state: Connection;
    title: string | null;
    username: string | null;
    /** The page with the settings can be opened. */
    settings: boolean;
    /** From Telegram and from the site together. */
    players: number;
    /** The own row when it is below the table. */
    below: { place: number; points: number } | null;
    /** Posted games that can still be predicted. */
    games: NhlGameView[];
}

interface LeagueClientProps {
    league: { id: string; name: string; tournaments: TournamentCode[]; avatar: string | null; banner: string | null; ownerId: string; isPublic: boolean; memberCount: number; members: { id: string; name: string }[] };
    inviteUrl: string;
    entries: ScoreBoardEntry[];
    /** Of a league that is played in a Telegram channel. */
    channel: ChannelSide | null;
    /** Those who cannot come back. Only the owner gets them. */
    banned: { userId: string; name: string }[];
    /** The tournament of the table, or the sum of all. */
    shown: TournamentCode | "all";
    period: ScoreBoardPeriod;
    /** The storage for pictures is set up. */
    canUpload: boolean;
    me: string;
}

export default function LeagueClient({ league, inviteUrl, entries, channel, banned, shown, period, canUpload, me }: LeagueClientProps) {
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

    return (
        // One tournament puts the page into its colors, the sum of all is neutral.
        <div
            data-league={view.shown === "all" ? undefined : view.shown}
            className="mx-auto grid w-full max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-12 pt-6 sm:px-6 md:pt-8"
        >
            <LeagueBand
                heading="h1"
                eyebrow={
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {t("back")}
                    </Link>
                }
                name={league.name}
                text={channel ? t("channel.playing", { count: channel.players }) : t("members", { count: league.members.length })}
                tournaments={league.tournaments}
                avatar={league.avatar}
                banner={league.banner}
            />
            <div className="flex flex-wrap items-center gap-3">
                {league.tournaments.length > 1 && (
                    <Segmented
                        ariaLabel={t("tournaments")}
                        value={view.shown}
                        onChange={(id) => change({ shown: id })}
                        options={[{ id: "all" as const, label: t("allTournaments") }, ...league.tournaments.map((code) => ({ id: code, label: TOURNAMENTS[code].name }))]}
                    />
                )}
                <PeriodToggle value={view.period} onChange={(id) => change({ period: id })} />
            </div>

            {league.members.length === 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            {channel && (
                <section aria-labelledby="channel-heading" className="card p-4">
                    <h2 id="channel-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{t("channel.heading")}</h2>
                    <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 6, overflowWrap: "anywhere" }}>
                        {tConnect(channel.state, { channel: channel.title ?? "" })}
                    </p>
                    <div className="flex flex-wrap gap-2 [&:not(:empty)]:mt-3">
                        {isOwner && channel.settings && <ButtonLink href={`/channels/${league.id}`} size="sm" variant="brand">{t("channel.settings")}</ButtonLink>}
                        {channel.state === "connected" && channel.username && (
                            <a href={`https://t.me/${channel.username}`} target="_blank" rel="noreferrer" className={buttonClass({ variant: "outline", size: "sm" })}>
                                {t("channel.open")}
                            </a>
                        )}
                    </div>
                </section>
            )}

            <div aria-busy={loading} style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s" }}>
                <ScoreBoardTable data={{ entries }} currentUserId={me} />
                <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 10 }}>
                    {channel?.below && <strong className="block text-ink">{t("channel.below", channel.below)}</strong>}
                    {t(channel ? "channel.scoringNote" : "scoringNote")}
                    {view.shown === "all" && ` ${t("sumNote")}`}
                    {view.shown === "all" && league.tournaments.includes("NHL") && ` ${t("sumNoteNhl")}`}
                </p>
            </div>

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
                        {canUpload && <LeaguePictures leagueId={league.id} has={{ avatar: league.avatar !== null, banner: league.banner !== null }} />}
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
                                question={t(channel ? "channel.deleteQuestion" : "deleteQuestion")}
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

interface SaveFormProps {
    save: (form: FormData) => Promise<LeagueActionState>;
    button: string;
    saved: string;
    children: ReactNode;
}

/** One setting of the league with its own button. */
function SaveForm({ save, button, saved, children }: SaveFormProps) {
    const [pending, start] = useTransition();
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    const saveRef = useRef<HTMLButtonElement>(null);
    // The button is disabled while saving, which drops the focus.
    useEffect(() => {
        if (result && !pending && isFocusLost()) saveRef.current?.focus();
    }, [result, pending]);
    return (
        <form
            noValidate
            onChange={() => setResult(null)}
            onSubmit={(e) => {
                e.preventDefault(); // not a form action: React would empty the form after an error
                const form = new FormData(e.currentTarget);
                start(async () => {
                    const error = await save(form);
                    setResult(error ? { ok: false, text: error.message } : { ok: true, text: saved });
                });
            }}
        >
            {children}
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button ref={saveRef} type="submit" size="sm" variant="brand" pending={pending}>{button}</Button>
                <span role="status" style={{ fontSize: 13, color: result?.ok ? "var(--win-ink)" : "var(--loss-ink)" }}>{result?.text}</span>
            </div>
        </form>
    );
}
