"use client";

import Form from "next/form";
import Image from "next/image";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CardHead, FavoriteMark, PickLink, PickResult, ScoreLabel, StatsLink } from "@/app/client/components/stadium/CardParts";
import { Chip } from "@/app/client/components/stadium/Chip";
import { FormDots } from "@/app/client/components/stadium/FormDots";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import { PickFields, SAVE_PICK } from "@/app/client/components/stadium/PickFields";
import { Button } from "@/app/client/components/ui/Button";
import { CompactScoreInput } from "@/app/client/components/ui/CompactScoreInput";
import { isFocusLost } from "@/app/client/lib/focus";
import { roundLabel } from "@/app/client/lib/stageLabel";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import type { MatchView, TeamView } from "@/app/server/services/matchView";

/** The text of a score after regulation time. */
const AFTER = { ET: "match.afterExtraTime", PEN: "match.penaltyShootout", OT: "nhl.final.OT", SO: "nhl.final.SO" } as const;

function useKickoff() {
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    return (startsAt: string, timeZone?: string) => {
        const at = new Date(startsAt);
        const date = at.toLocaleDateString(tag, { weekday: "short", day: "numeric", month: "short", timeZone });
        return `${date} · ${at.toLocaleTimeString(tag, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone })}`;
    };
}

/** The crest stands above the name, and beside it on a wide card. */
function Team({ team, away = false, favorite }: { team: TeamView; away?: boolean; favorite: boolean }) {
    return (
        <div className={`flex min-w-0 flex-col items-center gap-1.5 text-center @xl:gap-3 ${away ? "@xl:flex-row-reverse @xl:text-right" : "@xl:flex-row @xl:text-left"}`}>
            <span
                className="flex shrink-0 items-center justify-center"
                style={{ width: 48, height: 48, borderRadius: "var(--r-lg)", background: "var(--plate)", border: "1px solid var(--line)" }}
            >
                {team.crest ? (
                    <Image src={team.crest} alt="" width={40} height={40} style={{ width: 40, height: 40, objectFit: "contain" }} />
                ) : (
                    <span className="font-display" style={{ fontSize: 12, fontWeight: 800, color: "var(--plate-ink)" }}>
                        {(team.tla || team.name || "?").slice(0, 3).toUpperCase()}
                    </span>
                )}
            </span>
            <div className="min-w-0 max-w-full">
                <div className="font-display" style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" }}>
                    {team.name}
                    {favorite && <FavoriteMark />}
                </div>
                {team.form && (
                    <div className={`mt-1.5 flex justify-center ${away ? "@xl:justify-end" : "@xl:justify-start"}`}>
                        <FormDots form={team.form} teamName={team.name} />
                    </div>
                )}
            </div>
        </div>
    );
}

interface Props {
    match: MatchView;
    /** view: the pick is made on the page of the match. */
    mode?: "view" | "predict";
    /** In a list of one tournament by days: only the time of the start. Without it the card names its tournament and date. */
    time?: string;
    /** Must be stable (useCallback): called after a pick is saved. */
    onSaved?: () => void;
    /** Shown next to the save button until there is a pick. */
    note?: ReactNode;
    /** Ids of the favourite teams, which get a star. */
    favorites?: number[];
}

/** A match of any sport. */
export function MatchCard({ match, mode = "predict", time, onSaved, note, favorites = [] }: Props) {
    const t = useTranslations();
    const kickoff = useKickoff();
    const { sport, id, href, home, away, status, open, score, after, pick, points } = match;
    const tournament = TOURNAMENTS[match.tournament];

    const [homeScore, setHomeScore] = useState<number | null>(pick?.home ?? null);
    const [awayScore, setAwayScore] = useState<number | null>(pick?.away ?? null);
    const [isEditing, setIsEditing] = useState(!pick);
    const [editAsked, setEditAsked] = useState(false);
    const [state, action, pending] = useActionState(SAVE_PICK[sport], undefined);
    const [handled, setHandled] = useState(state);
    const articleRef = useRef<HTMLElement>(null);
    const homeInputRef = useRef<HTMLInputElement>(null);

    // A new answer from the server: applied in the same render, so the card never shows a mix of the two.
    if (state !== handled) {
        setHandled(state);
        if (state?.success) {
            setEditAsked(false);
            setIsEditing(false);
        }
    }

    // "Save" and "Edit" replace each other: without this the focus is lost with the pressed button.
    useEffect(() => {
        if (editAsked && isEditing) homeInputRef.current?.focus();
    }, [editAsked, isEditing]);
    useEffect(() => {
        if (state && isFocusLost()) articleRef.current?.querySelector<HTMLElement>("[data-pick-button]")?.focus();
    }, [state, isEditing]);

    useEffect(() => {
        if (state?.success) onSaved?.();
    }, [state, onSaved]);

    const teams = `${home.name} – ${away.name}`;
    const round = match.round && roundLabel(t, match.round);
    // The home page refreshes only later: a pick saved a moment ago is known from the answer.
    const hasPick = !!pick || !!state?.success;

    const chip = (() => {
        if (open) return null;
        if (status === "FINISHED") return <Chip tone="final">{t("match.final")}</Chip>;
        if (status === "IN_PLAY" || status === "PAUSED") return <Chip tone="live">{t("match.live")}</Chip>;
        if (status === "POSTPONED" || status === "SUSPENDED" || status === "CANCELED") return <Chip tone="warn">{t(`match.state.${status}`)}</Chip>;
        return <Chip tone="live">{t("match.liveResultPending")}</Chip>; // started, but not synced yet
    })();

    return (
        <article ref={articleRef} aria-label={teams} className="card @container overflow-hidden" style={{ boxShadow: "0 1px 0 rgba(0,0,0,0.04), 0 6px 18px rgba(15,25,15,0.05)" }}>
            {time ? (
                <CardHead href={href} label={time} teams={teams} right={chip} />
            ) : (
                <CardHead
                    href={href}
                    emblem={tournament.emblem}
                    label={[tournament.name, round].filter(Boolean).join(" · ")}
                    teams={teams}
                    right={chip ?? <span className="shrink-0" style={{ fontWeight: 500 }}><LocalTime format={(tz) => kickoff(match.startsAt, tz)} /></span>}
                />
            )}

            <div style={{ padding: 14 }}>
                <div className="grid items-center gap-2" style={{ gridTemplateColumns: "1fr auto 1fr" }}>
                    <Team team={home} favorite={favorites.includes(home.id)} />
                    <div className="flex flex-col items-center" style={{ gap: 4 }}>
                        {score && <ScoreLabel regulation={after.length > 0} />}
                        {open && mode === "view" ? (
                            <PickLink href={href} pick={pick} teams={teams} />
                        ) : open ? (
                            <CompactScoreInput
                                homeInputRef={homeInputRef}
                                homeScore={homeScore}
                                awayScore={awayScore}
                                onHomeScoreChange={setHomeScore}
                                onAwayScoreChange={setAwayScore}
                                homeLabel={t("aria.score", { team: home.name })}
                                awayLabel={t("aria.score", { team: away.name })}
                                disabled={!isEditing}
                            />
                        ) : (
                            <span className="font-display" style={{ fontSize: 24, fontWeight: 700, color: score ? "var(--ink)" : "var(--ink2)" }}>
                                {score ? `${score.home}–${score.away}` : t("common.vs")}
                            </span>
                        )}
                        {after.map(({ by, home, away }) => (
                            <span key={by} className="text-center" style={{ fontSize: 12, color: "var(--ink2)" }}>{t(AFTER[by], { home, away })}</span>
                        ))}
                        {sport === "hockey" && !time && !score && (
                            <span className="text-center" style={{ fontSize: 12, color: "var(--ink2)" }}>{t("nhl.regulationOnly")}</span>
                        )}
                    </div>
                    <Team team={away} away favorite={favorites.includes(away.id)} />
                </div>

                {!(open && mode === "view") && <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginTop: 12, minHeight: 36, fontSize: 13, color: "var(--ink2)" }}>
                    {open ? (
                        <>
                            {note && !hasPick && !(state?.message && !pending) && <span>{note}</span>}
                            <span role="status" style={{ color: state?.success ? "var(--win-ink)" : "var(--loss-ink)" }}>
                                {!pending && (!state?.success || !isEditing) ? state?.message : null}
                            </span>
                            {isEditing ? (
                                <Form action={action} style={{ marginLeft: "auto" }}>
                                    <PickFields sport={sport} id={id} competitionId={tournament.competitionId} home={homeScore} away={awayScore} />
                                    <Button data-pick-button type="submit" size="sm" disabled={homeScore === null || awayScore === null} pending={pending}>
                                        {t(pending ? "action.saving" : hasPick ? "action.updatePick" : "action.lockInPick")}
                                    </Button>
                                </Form>
                            ) : (
                                <Button
                                    data-pick-button
                                    size="sm"
                                    variant="outline"
                                    style={{ marginLeft: "auto" }}
                                    onClick={() => {
                                        setIsEditing(true);
                                        setEditAsked(true);
                                    }}
                                >
                                    {t("action.editPick")}
                                </Button>
                            )}
                        </>
                    ) : pick && points !== null ? (
                        <PickResult pick={pick} points={points} />
                    ) : pick ? (
                        <span style={{ fontWeight: 600 }}>{t("match.yourPick", { home: pick.home, away: pick.away })}</span>
                    ) : (
                        <span>{t("match.noPick")}</span>
                    )}
                </div>}
            </div>
            <StatsLink href={href} teams={teams} />
        </article>
    );
}
