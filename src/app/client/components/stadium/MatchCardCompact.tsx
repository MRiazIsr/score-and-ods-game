"use client";

import Link from "next/link";
import Image from "next/image";
import Form from "next/form";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import type { Match } from "@/app/server/modules/competitions/types";
import type { TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import { Chip } from "./Chip";
import { FormDots } from "./FormDots";
import { CompactScoreInput } from "@/app/client/components/ui/CompactScoreInput";
import { calculatePoints } from "@/app/server/services/ScoringService";
import { saveMatchScore } from "@/app/actions/matches";
import { isPredictionOpen } from "@/app/client/lib/isPredictionOpen";
import { isFocusLost } from "@/app/client/lib/focus";
import { roundLabel } from "@/app/client/lib/stageLabel";

type Mode = "view" | "predict";

interface Props {
    match: Match;
    homeForm: TeamFormResult[];
    awayForm: TeamFormResult[];
    mode?: Mode;
    /** Must be stable (useCallback): called after a pick is saved. */
    onSaved?: (matchId: number) => void;
    /** Shown next to the save button until there is a pick. */
    note?: ReactNode;
}

function isLive(match: Match): boolean {
    return (
        match.status === "IN_PLAY" ||
        match.status === "LIVE" ||
        match.status === "PAUSED"
    );
}

function isFinished(match: Match): boolean {
    return match.status === "FINISHED";
}

function useFormatKickoff() {
    const locale = useLocale();
    return (utcDate: string, timeZone?: string) => {
        const d = new Date(utcDate);
        const date = d.toLocaleDateString(locale === "ru" ? "ru-RU" : "en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone,
        });
        const time = d.toLocaleTimeString(locale === "ru" ? "ru-RU" : "en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone,
        });
        return `${date} · ${time}`;
    };
}

function TeamRow({
    name,
    tla,
    crest,
    form,
    align,
    stacked,
}: {
    name: string;
    tla: string;
    crest: string;
    form: TeamFormResult[];
    align: "left" | "right";
    /** Phones: crest above the name, so the score inputs leave room for the whole name. */
    stacked: boolean;
}) {
    const isRight = align === "right";
    const crestNode = (
        <div
            className="flex items-center justify-center"
            style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: "var(--plate)",
                border: "1px solid var(--line)",
                flexShrink: 0,
            }}
        >
            {crest ? (
                <Image
                    src={crest}
                    alt=""
                    width={28}
                    height={28}
                    style={{ width: "auto", height: 28, objectFit: "contain" }}
                />
            ) : (
                <span
                    className="font-display"
                    style={{ fontSize: 12, fontWeight: 800, color: "var(--plate-ink)" }}
                >
                    {(tla || name || "?").slice(0, 3).toUpperCase()}
                </span>
            )}
        </div>
    );

    const textNode = (
        <div className={`min-w-0 ${stacked ? "max-sm:w-full max-sm:!text-center" : ""}`} style={{ textAlign: isRight ? "right" : "left" }}>
            <div
                className="font-display"
                style={{
                    fontSize: 14,
                    overflowWrap: "break-word",
                    fontWeight: 700,
                    color: "var(--ink)",
                    lineHeight: 1.2,
                }}
                title={name}
            >
                {name}
            </div>
            <div className={stacked ? "max-sm:flex max-sm:justify-center" : ""} style={{ marginTop: 4 }}>
                <FormDots form={form} teamName={name} align={isRight ? "end" : "start"} />
            </div>
        </div>
    );

    return (
        <div
            className={`flex items-center min-w-0 ${isRight ? "justify-end" : "justify-start"} ${
                stacked ? `max-sm:justify-start ${isRight ? "max-sm:flex-col-reverse max-sm:!justify-end" : "max-sm:flex-col"}` : ""
            }`}
            style={{ gap: 10 }}
        >
            {isRight ? (
                <>
                    {textNode}
                    {crestNode}
                </>
            ) : (
                <>
                    {crestNode}
                    {textNode}
                </>
            )}
        </div>
    );
}

export function MatchCardCompact({ match, homeForm, awayForm, mode = "view", onSaved, note }: Props) {
    const t = useTranslations();
    const formatKickoff = useFormatKickoff();
    const live = isLive(match);
    const finished = isFinished(match);
    const locked = !isPredictionOpen(match);

    const regHome = match.score.regularTime.home ?? match.score.fullTime.home;
    const regAway = match.score.regularTime.away ?? match.score.fullTime.away;
    const hasResult = regHome !== null && regAway !== null;

    // Secondary line for finished non-REGULAR matches (extra time / penalties).
    const pen = match.score.penalties;
    const ftH = match.score.fullTime.home;
    const ftA = match.score.fullTime.away;
    const afterEtHome = ftH !== null ? ftH - (pen?.home ?? 0) : null;
    const afterEtAway = ftA !== null ? ftA - (pen?.away ?? 0) : null;
    const showAfterEt =
        finished &&
        match.score.duration !== "REGULAR" &&
        afterEtHome !== null &&
        afterEtAway !== null &&
        (afterEtHome !== regHome || afterEtAway !== regAway);
    const showPenalties =
        finished && pen !== null && pen.home !== null && pen.away !== null;

    const [homeScore, setHomeScore] = useState<number | null>(
        match.predictedScore?.isPredicted ? match.predictedScore.home : null,
    );
    const [awayScore, setAwayScore] = useState<number | null>(
        match.predictedScore?.isPredicted ? match.predictedScore.away : null,
    );
    const [isPredicted, setIsPredicted] = useState<boolean>(
        match.predictedScore?.isPredicted ?? false,
    );
    const [isEditing, setIsEditing] = useState<boolean>(
        !match.predictedScore?.isPredicted,
    );
    const scoreReady = homeScore !== null && awayScore !== null;
    const [state, action, pending] = useActionState(saveMatchScore, undefined);
    const [showMessage, setShowMessage] = useState(false);
    const articleRef = useRef<HTMLElement>(null);
    const homeInputRef = useRef<HTMLInputElement>(null);
    const [editAsked, setEditAsked] = useState(false);

    // "Save" and "Edit" replace each other: without this the focus is lost with the pressed button.
    useEffect(() => {
        if (editAsked && isEditing) homeInputRef.current?.focus();
    }, [editAsked, isEditing]);
    useEffect(() => {
        if (state && isFocusLost()) articleRef.current?.querySelector<HTMLElement>("[data-pick-button]")?.focus();
    }, [state, isEditing]);

    useEffect(() => {
        if (!state?.message) return;
        setShowMessage(true);
        if (state.success) {
            setEditAsked(false);
            setIsPredicted(true);
            setIsEditing(false);
            onSaved?.(match.id);
        }
        if (!state.success) return; // an error stays until the next try
        const timer = setTimeout(() => setShowMessage(false), 3000);
        return () => clearTimeout(timer);
    }, [state, onSaved, match.id]);

    const headerRight = (() => {
        if (live) return <Chip tone="live">{t("match.live")}</Chip>;
        if (finished) return <Chip tone="final">{t("match.final")}</Chip>;
        return (
            <span className="flex-shrink-0" style={{ fontWeight: 500, fontSize: 12, color: "var(--ink2)" }}>
                <LocalTime format={(tz) => formatKickoff(match.utcDate, tz)} />
            </span>
        );
    })();

    const round = roundLabel(t, match);
    const teams = `${match.homeTeam.name} – ${match.awayTeam.name}`;
    const pickLink = mode === "view" && !locked && !hasResult;

    const center = (() => {
        if (hasResult) {
            return (
                <div
                    className="font-display flex items-center"
                    style={{ gap: 8, fontSize: 24, fontWeight: 700, color: "var(--ink)" }}
                >
                    <span>{regHome}</span>
                    <span style={{ color: "var(--ink2)" }}>–</span>
                    <span>{regAway}</span>
                </div>
            );
        }
        if (mode === "predict" && !finished && (!locked || isPredicted)) {
            return (
                <CompactScoreInput
                    homeInputRef={homeInputRef}
                    homeScore={homeScore}
                    awayScore={awayScore}
                    onHomeScoreChange={setHomeScore}
                    onAwayScoreChange={setAwayScore}
                    homeLabel={t("aria.score", { team: match.homeTeam.name })}
                    awayLabel={t("aria.score", { team: match.awayTeam.name })}
                    disabled={!isEditing || locked}
                />
            );
        }
        if (pickLink) {
            const pick = match.predictedScore?.isPredicted ? match.predictedScore : null;
            return (
                <Link
                    href={`/match/${match.id}`}
                    className="tap inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    style={{
                        minWidth: 92,
                        minHeight: 36,
                        padding: "6px 12px",
                        color: pick ? "var(--brand)" : "var(--brand-ink)",
                        border: `1.5px solid ${pick ? "var(--brand)" : "var(--brand-ink)"}`,
                        borderRadius: 6,
                        fontSize: 14,
                        fontWeight: 700,
                    }}
                >
                    {pick ? (
                        <>
                            <span className="font-display" style={{ fontSize: 17 }}>{pick.home}–{pick.away}</span>
                            <Pencil aria-hidden className="h-3.5 w-3.5" />
                            <span className="sr-only">, {t("action.editPick")}</span>
                        </>
                    ) : (
                        t("action.pick")
                    )}
                    <span className="sr-only">, {teams}</span>
                </Link>
            );
        }
        return (
            <div
                className="font-display"
                style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: "var(--ink2)",
                    letterSpacing: 2,
                }}
            >
                {t("common.vs").toUpperCase()}
            </div>
        );
    })();

    const footer = (() => {
        if (mode === "view") {
            if (finished && match.predictedScore?.isPredicted) {
                const pts = calculatePoints(
                    { home: match.predictedScore.home, away: match.predictedScore.away },
                    { home: regHome ?? 0, away: regAway ?? 0 },
                );
                const positive = pts > 0;
                return (
                    <div
                        className="flex items-center justify-between"
                        style={{
                            marginTop: 10,
                            padding: "8px 10px",
                            background: positive ? "var(--brand-soft)" : "var(--loss-soft)",
                            borderRadius: 6,
                        }}
                    >
                        <span
                            style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: positive ? "var(--brand)" : "var(--loss-ink)",
                            }}
                        >
                            {t("match.yourPick", {
                                home: match.predictedScore.home,
                                away: match.predictedScore.away,
                            })}
                        </span>
                        <span
                            className="font-display"
                            style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: positive ? "var(--brand)" : "var(--loss-ink)",
                            }}
                        >
                            {positive
                                ? t("match.predictionPoints", { pts })
                                : t("match.noPts")}
                        </span>
                    </div>
                );
            }
            if (live && match.predictedScore?.isPredicted) {
                return (
                    <div
                        className="flex items-center justify-between"
                        style={{
                            marginTop: 10,
                            padding: "8px 10px",
                            background: "var(--live-wash)",
                            borderRadius: 6,
                        }}
                    >
                        <span
                            style={{ fontSize: 12, color: "var(--live-ink)", fontWeight: 600 }}
                        >
                            {t("match.yourPick", {
                                home: match.predictedScore.home,
                                away: match.predictedScore.away,
                            })}
                        </span>
                        <span style={{ fontSize: 12, color: "var(--live-ink)" }}>
                            {t("match.liveResultPending")}
                        </span>
                    </div>
                );
            }
            return null;
        }

        // mode === "predict"
        if (finished) return null;

        return (
            <div
                className="flex flex-wrap items-center justify-between"
                style={{ marginTop: 12, gap: 8 }}
            >
                <div className="flex items-center" style={{ gap: 8, minHeight: 26 }}>
                    {isPredicted && !isEditing && !live && (
                        <Chip tone="brand">
                            {t("match.lockedInBadge", {
                                home: homeScore ?? 0,
                                away: awayScore ?? 0,
                            })}
                        </Chip>
                    )}
                    {live && isPredicted && (
                        <Chip tone="live">
                            {t("match.pickPending", {
                                home: homeScore ?? 0,
                                away: awayScore ?? 0,
                            })}
                        </Chip>
                    )}
                    {locked && !isPredicted && (
                        <span style={{ fontSize: 12, color: "var(--ink2)" }}>{t("match.noPick")}</span>
                    )}
                    {note && !locked && !isPredicted && !(showMessage && !pending) && (
                        <span style={{ fontSize: 13, color: "var(--ink2)" }}>{note}</span>
                    )}
                    <span
                        role="status"
                        style={{
                            fontSize: 12,
                            color: state?.success ? "var(--win-ink)" : "var(--loss-ink)",
                        }}
                    >
                        {showMessage && !pending ? state?.message : null}
                    </span>
                </div>

                <div style={{ marginLeft: "auto" }}>
                    {!locked &&
                        (isEditing ? (
                            <Form action={action} className="inline-flex">
                                <input
                                    type="hidden"
                                    name="competitionId"
                                    value={match.competition.id}
                                />
                                <input type="hidden" name="matchId" value={match.id} />
                                <input
                                    type="hidden"
                                    name="homeScore"
                                    value={homeScore ?? ""}
                                />
                                <input
                                    type="hidden"
                                    name="awayScore"
                                    value={awayScore ?? ""}
                                />
                                <input
                                    type="hidden"
                                    name="matchDay"
                                    value={match.matchday}
                                />
                                <button
                                    data-pick-button
                                    type="submit"
                                    disabled={pending || !scoreReady}
                                    className="uppercase"
                                    style={{
                                        padding: "7px 14px",
                                        background: !scoreReady ? "var(--line)" : pending ? "var(--busy-fill)" : "var(--red-fill)",
                                        color: scoreReady ? "var(--on-fill)" : "var(--ink2)",
                                        border: "none",
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        letterSpacing: 0.4,
                                        cursor: pending || !scoreReady ? "not-allowed" : "pointer",
                                        fontFamily: "inherit",
                                    }}
                                >
                                    {pending
                                        ? t("action.saving")
                                        : isPredicted
                                          ? t("action.updatePick")
                                          : t("action.lockInPick")}
                                </button>
                            </Form>
                        ) : (
                            <button
                                type="button"
                                data-pick-button
                                onClick={() => {
                                    setIsEditing(true);
                                    setEditAsked(true);
                                }}
                                className="uppercase"
                                style={{
                                    padding: "7px 14px",
                                    background: "transparent",
                                    color: "var(--brand-ink)",
                                    border: "1.5px solid var(--brand-ink)",
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    letterSpacing: 0.4,
                                    cursor: "pointer",
                                    fontFamily: "inherit",
                                }}
                            >
                                {t("action.editPick")}
                            </button>
                        ))}
                </div>
            </div>
        );
    })();

    return (
        <article
            ref={articleRef}
            aria-label={teams}
            style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                boxShadow:
                    "0 1px 0 rgba(0,0,0,0.04), 0 6px 18px rgba(15,25,15,0.05)",
                overflow: "hidden",
            }}
        >
            <div
                className="flex items-center justify-between gap-2"
                style={{
                    padding: "0 14px",
                    borderBottom: "1px solid var(--line-soft)",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "var(--ink2)",
                }}
            >
                <span className="min-w-0">
                    <Link
                        href={`/match/${match.id}`}
                        className="flex min-h-[44px] items-center md:min-h-[36px]"
                        style={{
                            color: "var(--ink2)",
                            textDecoration: "none",
                        }}
                    >
                        {match.competition?.name ?? match.competition?.code ?? ""}
                        {round ? ` · ${round}` : ""}
                        <span className="sr-only">, {teams}</span>
                    </Link>
                </span>
                {headerRight}
            </div>

            <div style={{ padding: "14px 14px 12px" }}>
                <div
                    className="grid items-center gap-2 sm:gap-[14px]"
                    style={{ gridTemplateColumns: "1fr auto 1fr" }}
                >
                    <TeamRow
                        name={match.homeTeam.shortName || match.homeTeam.name}
                        tla={match.homeTeam.tla}
                        crest={match.homeTeam.crest}
                        form={homeForm}
                        align="left"
                        stacked={mode === "predict" || pickLink}
                    />
                    <div className="flex flex-col items-center justify-center">
                        {center}
                        {showAfterEt && (
                            <span style={{ fontSize: 12, color: "var(--ink2)", marginTop: 2 }}>
                                {t("match.afterExtraTime", { home: afterEtHome!, away: afterEtAway! })}
                            </span>
                        )}
                        {showPenalties && (
                            <span style={{ fontSize: 12, color: "var(--ink2)", marginTop: 2 }}>
                                {t("match.penaltyShootout", { home: pen!.home!, away: pen!.away! })}
                            </span>
                        )}
                    </div>
                    <TeamRow
                        name={match.awayTeam.shortName || match.awayTeam.name}
                        tla={match.awayTeam.tla}
                        crest={match.awayTeam.crest}
                        form={awayForm}
                        align="right"
                        stacked={mode === "predict" || pickLink}
                    />
                </div>
                {footer}
            </div>
        </article>
    );
}
