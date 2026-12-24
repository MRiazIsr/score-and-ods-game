"use client";

import Form from "next/form";
import Image from "next/image";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { saveNhlPick } from "@/app/actions/nhl";
import { CardHead, FavoriteMark, PickLink, StatsLink } from "@/app/client/components/stadium/CardParts";
import { Chip } from "@/app/client/components/stadium/Chip";
import { Button } from "@/app/client/components/ui/Button";
import { CompactScoreInput } from "@/app/client/components/ui/CompactScoreInput";
import { isFocusLost } from "@/app/client/lib/focus";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import type { NhlGameView, NhlTeamView } from "@/app/server/services/nhlGames";

function Team({ team, favorite }: { team: NhlTeamView; favorite: boolean }) {
    return (
        <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <span
                className="flex items-center justify-center"
                style={{ width: 48, height: 48, borderRadius: "var(--r-lg)", background: "var(--plate)", border: "1px solid var(--line)" }}
            >
                <Image src={team.logo} alt="" width={40} height={40} style={{ width: 40, height: 40, objectFit: "contain" }} />
            </span>
            <span className="font-display" style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" }}>
                {team.name}
                {favorite && <FavoriteMark />}
            </span>
        </div>
    );
}

interface Props {
    game: NhlGameView;
    time: ReactNode;
    /** view: the pick is made on the page of the game. */
    mode?: "view" | "predict";
    /** On the home page, among other sports: the card names its tournament and its rule. */
    home?: boolean;
    /** Must be stable (useCallback): called after a pick is saved. */
    onSaved?: () => void;
    /** Shown next to the save button until there is a pick. */
    note?: ReactNode;
    /** Ids of the favourite teams, which get a star. */
    favorites?: number[];
}

export function NhlGameCard({ game, time, mode = "predict", home: onHome = false, onSaved, note, favorites = [] }: Props) {
    const t = useTranslations();
    const { id, home, away, status, open, regulation, final, pick, points } = game;

    const [homeScore, setHomeScore] = useState<number | null>(pick?.home ?? null);
    const [awayScore, setAwayScore] = useState<number | null>(pick?.away ?? null);
    const [isEditing, setIsEditing] = useState(!pick);
    const [editAsked, setEditAsked] = useState(false);
    const [state, action, pending] = useActionState(saveNhlPick, undefined);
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

    const href = `/nhl/game/${id}`;
    const teams = `${home.name} – ${away.name}`;

    const chip = (() => {
        if (open) return null;
        if (status === "FINISHED") return <Chip tone="final">{t("match.final")}</Chip>;
        if (status === "IN_PLAY") return <Chip tone="live">{t("match.live")}</Chip>;
        if (status === "POSTPONED" || status === "SUSPENDED" || status === "CANCELED") return <Chip tone="warn">{t(`nhl.state.${status}`)}</Chip>;
        return <Chip tone="live">{t("match.liveResultPending")}</Chip>; // started, but not synced yet
    })();

    return (
        <article ref={articleRef} aria-label={teams} className="card overflow-hidden" style={{ boxShadow: "0 1px 0 rgba(0,0,0,0.04), 0 6px 18px rgba(15,25,15,0.05)" }}>
            {onHome ? (
                <CardHead href={href} emblem={TOURNAMENTS.NHL.emblem} label={TOURNAMENTS.NHL.name} teams={teams} right={chip ?? <span className="flex-shrink-0" style={{ fontWeight: 500 }}>{time}</span>} />
            ) : (
                <CardHead href={href} label={time} teams={teams} right={chip} />
            )}

            <div style={{ padding: 14 }}>
                <div className="grid items-center gap-2" style={{ gridTemplateColumns: "1fr auto 1fr" }}>
                    <Team team={home} favorite={favorites.includes(home.id)} />
                    <div className="flex flex-col items-center" style={{ gap: 4 }}>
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
                            <span className="font-display" style={{ fontSize: 24, fontWeight: 700, color: regulation ? "var(--ink)" : "var(--ink2)" }}>
                                {regulation ? `${regulation.home}–${regulation.away}` : t("common.vs")}
                            </span>
                        )}
                        {final && (
                            <span className="text-center" style={{ fontSize: 12, color: "var(--ink2)" }}>
                                {t(`nhl.final.${final.by}`, { home: final.home, away: final.away })}
                            </span>
                        )}
                        {onHome && !final && <span className="text-center" style={{ fontSize: 12, color: "var(--ink2)" }}>{t("nhl.regulationOnly")}</span>}
                    </div>
                    <Team team={away} favorite={favorites.includes(away.id)} />
                </div>

                {!(open && mode === "view") && <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginTop: 12, minHeight: 36, fontSize: 13, color: "var(--ink2)" }}>
                    {open ? (
                        <>
                            {note && !pick && !(state?.message && !pending) && <span>{note}</span>}
                            <span role="status" style={{ color: state?.success ? "var(--win-ink)" : "var(--loss-ink)" }}>
                                {!pending && (!state?.success || !isEditing) ? state?.message : null}
                            </span>
                            {isEditing ? (
                                <Form action={action} style={{ marginLeft: "auto" }}>
                                    <input type="hidden" name="gameId" value={id} />
                                    <input type="hidden" name="homeScore" value={homeScore ?? ""} />
                                    <input type="hidden" name="awayScore" value={awayScore ?? ""} />
                                    <Button data-pick-button type="submit" size="sm" disabled={homeScore === null || awayScore === null} pending={pending}>
                                        {t(pending ? "action.saving" : pick ? "action.updatePick" : "action.lockInPick")}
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
                    ) : pick ? (
                        <>
                            <span style={{ fontWeight: 600 }}>{t("match.yourPick", { home: pick.home, away: pick.away })}</span>
                            {points !== null && (
                                <span className="font-display" style={{ fontSize: 14, fontWeight: 700, color: points > 0 ? "var(--brand)" : "var(--loss-ink)" }}>
                                    {points > 0 ? t("match.predictionPoints", { pts: points }) : t("match.noPts")}
                                </span>
                            )}
                        </>
                    ) : (
                        <span>{t("match.noPick")}</span>
                    )}
                </div>}
            </div>
            <StatsLink href={href} teams={teams} />
        </article>
    );
}
