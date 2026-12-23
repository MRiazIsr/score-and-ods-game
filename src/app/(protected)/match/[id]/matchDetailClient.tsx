"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import type { Match } from "@/app/server/modules/competitions/types";
import type { TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import type { CrowdBucket } from "@/app/server/services/auth/CrowdService";
import { Chip } from "@/app/client/components/stadium/Chip";
import { Stepper } from "@/app/client/components/stadium/Stepper";
import { FormRibbon, type FormResult } from "@/app/client/components/stadium/FormRibbon";
import { CrowdBars } from "@/app/client/components/stadium/CrowdBars";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { isFocusLost } from "@/app/client/lib/focus";
import { roundLabel } from "@/app/client/lib/stageLabel";
import { isPredictionOpen } from "@/app/client/lib/isPredictionOpen";
import { saveMatchScore } from "@/app/actions/matches";
import { calculatePoints, SCORING_RULES as RULES } from "@/app/server/services/ScoringService";

interface MatchDetailClientProps {
    match: Match;
    season: number;
    homeForm: TeamFormResult[];
    awayForm: TeamFormResult[];
    crowd: CrowdBucket[];
    h2h: Match[];
}

function computeWDL(form: TeamFormResult[]): { w: number; d: number; l: number } {
    return form.reduce(
        (acc, f) => {
            if (f.result === "W") acc.w++;
            else if (f.result === "D") acc.d++;
            else acc.l++;
            return acc;
        },
        { w: 0, d: 0, l: 0 },
    );
}

function useFormatKickoff() {
    const locale = useLocale();
    const t = useTranslations("match");
    return (utcDate: string, status: string, timeZone?: string) => {
        if (status === "FINISHED") return t("finished");
        const d = new Date(utcDate);
        return d.toLocaleDateString(locale === "ru" ? "ru-RU" : "en-GB", {
            weekday: "long",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone,
        });
    };
}

function useOutcomeLabel() {
    const t = useTranslations("match");
    return (h: number, a: number, homeName: string, awayName: string): string => {
        if (h > a) return t("win", { team: homeName });
        if (h < a) return t("win", { team: awayName });
        return t("draw");
    };
}

export default function MatchDetailClient({ match, season, homeForm, awayForm, crowd, h2h }: MatchDetailClientProps) {
    const t = useTranslations();
    const regHome = match.score.regularTime.home ?? match.score.fullTime.home;
    const regAway = match.score.regularTime.away ?? match.score.fullTime.away;
    const pen = match.score.penalties;
    const ftH = match.score.fullTime.home;
    const ftA = match.score.fullTime.away;
    const afterEtHome = ftH !== null ? ftH - (pen?.home ?? 0) : null;
    const afterEtAway = ftA !== null ? ftA - (pen?.away ?? 0) : null;
    const isFinished = match.status === "FINISHED";
    const isLive = match.status === "IN_PLAY" || match.status === "LIVE" || match.status === "PAUSED";
    const showAfterEt =
        isFinished &&
        match.score.duration !== "REGULAR" &&
        afterEtHome !== null &&
        afterEtAway !== null &&
        (afterEtHome !== regHome || afterEtAway !== regAway);
    const showPenalties = isFinished && pen !== null && pen.home !== null && pen.away !== null;
    const formatKickoff = useFormatKickoff();
    const outcomeLabel = useOutcomeLabel();
    const initialH = match.predictedScore?.isPredicted ? match.predictedScore.home : null;
    const initialA = match.predictedScore?.isPredicted ? match.predictedScore.away : null;
    const [h, setH] = useState<number | null>(initialH);
    const [a, setA] = useState<number | null>(initialA);

    const locked = !isPredictionOpen(match);
    const scoreReady = h !== null && a !== null;
    const round = roundLabel(t, match);
    const hasPick = !!match.predictedScore?.isPredicted;

    const [state, formAction, pending] = useActionState(saveMatchScore, undefined);
    const submitRef = useRef<HTMLButtonElement>(null);
    // The button is disabled while saving, which drops the focus.
    useEffect(() => {
        if (state && isFocusLost()) submitRef.current?.focus();
    }, [state]);

    const homeWDL = computeWDL(homeForm);
    const awayWDL = computeWDL(awayForm);
    const homeResults: FormResult[] = homeForm.map((f) => f.result);
    const awayResults: FormResult[] = awayForm.map((f) => f.result);

    return (
        <div style={{ background: "var(--paper)", minHeight: "calc(100vh - 56px)" }}>
            <div
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-1 md:px-6 md:py-3.5"
                style={{
                    borderBottom: "1px solid var(--line)",
                    background: "var(--card)",
                }}
            >
                <Link
                    href="/dashboard"
                    className="tap uppercase"
                    style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--ink2)",
                        letterSpacing: 0.4,
                        textDecoration: "none",
                    }}
                >
                    {t("action.back")}
                </Link>
                <div style={{ flex: 1 }} />
                <Chip>{match.competition.name}</Chip>
                {round && <Chip>{round}</Chip>}
                {isLive ? (
                    <Chip tone="live">{t("match.live")}</Chip>
                ) : isFinished ? (
                    <Chip tone="final">{t("match.final")}</Chip>
                ) : null}
            </div>

            <h1 className="sr-only">
                {match.homeTeam.name} – {match.awayTeam.name}
            </h1>

            {/* HERO */}
            <div className="px-4 pb-7 pt-8 text-center md:pt-10">
                <div
                    className="uppercase"
                    style={{
                        fontSize: 12,
                        color: "var(--ink2)",
                        fontWeight: 600,
                        letterSpacing: 0.6,
                    }}
                >
                    <LocalTime format={(tz) => formatKickoff(match.utcDate, match.status, tz)} />
                </div>
                <div
                    className="mx-auto mt-6 grid max-w-[640px] items-center gap-2 sm:gap-8"
                    style={{
                        gridTemplateColumns: "1fr auto 1fr",
                    }}
                >
                    <TeamHero team={match.homeTeam} wdl={homeWDL} form={homeResults} />
                    {(isFinished || isLive) && regHome !== null && regAway !== null ? (
                        <div>
                            <div
                                className="font-display text-3xl sm:text-[40px]"
                                style={{ fontWeight: 800, letterSpacing: -1, whiteSpace: "nowrap", color: "var(--ink)" }}
                            >
                                {regHome}–{regAway}
                            </div>
                            {showAfterEt && (
                                <div style={{ fontSize: 12, color: "var(--ink2)", marginTop: 4 }}>
                                    {t("match.afterExtraTime", { home: afterEtHome!, away: afterEtAway! })}
                                </div>
                            )}
                            {showPenalties && (
                                <div style={{ fontSize: 12, color: "var(--ink2)", marginTop: 2 }}>
                                    {t("match.penaltyShootout", { home: pen!.home!, away: pen!.away! })}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div
                            className="font-display uppercase"
                            style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: "var(--ink2)",
                                letterSpacing: 2,
                            }}
                        >
                            {t("common.vs")}
                        </div>
                    )}
                    <TeamHero team={match.awayTeam} wdl={awayWDL} form={awayResults} reverse />
                </div>
            </div>

            <div className="mx-auto max-w-[780px] px-4 pb-10 md:px-6">
                {/* Score picker */}
                <div
                    className="p-4 md:p-6"
                    style={{
                        background: "var(--card)",
                        border: "1px solid var(--line)",
                        borderRadius: 10,
                        boxShadow: "0 1px 0 rgba(0,0,0,0.04), 0 8px 24px rgba(15,25,15,0.06)",
                    }}
                >
                    <h2
                        className="uppercase"
                        style={{
                            fontSize: 12,
                            fontWeight: 700,
                            letterSpacing: 0.5,
                            color: "var(--ink2)",
                            marginBottom: 16,
                            textAlign: "center",
                        }}
                    >
                        {t("match.yourPrediction")}
                    </h2>

                    {locked && !hasPick ? (
                        <div style={{ fontSize: 13, color: "var(--ink2)", textAlign: "center" }}>
                            {t("match.noPick")}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-2 sm:gap-5">
                            <Stepper
                                value={h}
                                onChange={setH}
                                fullLabel={match.homeTeam.name || undefined}
                                label={match.homeTeam.tla || match.homeTeam.name || t("match.home")}
                                disabled={locked}
                            />
                            <Stepper
                                value={a}
                                onChange={setA}
                                fullLabel={match.awayTeam.name || undefined}
                                label={match.awayTeam.tla || match.awayTeam.name || t("match.away")}
                                disabled={locked}
                            />
                        </div>
                    )}

                    {!locked && (
                        <div
                            className="flex flex-wrap items-center justify-between gap-2"
                            style={{
                                marginTop: 20,
                                padding: "12px 14px",
                                background: "var(--paper)",
                                borderRadius: 6,
                            }}
                        >
                            <div>
                                <div
                                    className="uppercase"
                                    style={{
                                        fontSize: 12,
                                        color: "var(--ink2)",
                                        fontWeight: 600,
                                        letterSpacing: 0.5,
                                    }}
                                >
                                    {t("match.ifThisHolds")}
                                </div>
                                <div style={{ fontSize: 14, marginTop: 2 }}>
                                    {h !== null && a !== null
                                        ? `${h}–${a} ${outcomeLabel(h, a, match.homeTeam.name ?? t("match.home"), match.awayTeam.name ?? t("match.away"))}`
                                        : t("match.pickBoth")}
                                </div>
                            </div>
                            <div className="sm:text-right">
                                <div
                                    className="font-display"
                                    style={{ fontSize: 22, fontWeight: 700, color: "var(--brand)" }}
                                >
                                    {t("match.predictionPoints", { pts: RULES.exact })}
                                </div>
                                <div style={{ fontSize: 12, color: "var(--ink2)" }}>{t("match.maxPossible")}</div>
                            </div>
                        </div>
                    )}

                    {!locked && (
                        <form action={formAction} style={{ marginTop: 20 }}>
                            <input type="hidden" name="competitionId" value={match.competition.id} />
                            <input type="hidden" name="matchId" value={match.id} />
                            <input type="hidden" name="matchDay" value={match.matchday} />
                            <input type="hidden" name="homeScore" value={h ?? ""} />
                            <input type="hidden" name="awayScore" value={a ?? ""} />
                            <button
                                ref={submitRef}
                                type="submit"
                                disabled={pending || !scoreReady}
                                className="uppercase"
                                style={{
                                    width: "100%",
                                    padding: "14px",
                                    background: !scoreReady ? "var(--line)" : pending ? "var(--busy-fill)" : "var(--red-fill)",
                                    color: scoreReady ? "var(--on-fill)" : "var(--ink2)",
                                    border: "none",
                                    borderRadius: 6,
                                    fontFamily: "inherit",
                                    fontSize: 14,
                                    fontWeight: 700,
                                    letterSpacing: 0.4,
                                    cursor: pending || !scoreReady ? "not-allowed" : "pointer",
                                }}
                            >
                                {pending
                                    ? t("action.saving")
                                    : !scoreReady
                                      ? t("action.lockInPick")
                                      : match.predictedScore?.isPredicted
                                      ? t("match.updatePickLong", { home: h, away: a })
                                      : t("match.lockInScore", { home: h, away: a })}
                            </button>
                            <div
                                role="status"
                                style={{
                                    marginTop: state?.message ? 10 : 0,
                                    fontSize: 13,
                                    color: state?.success ? "var(--win-ink)" : "var(--loss-ink)",
                                    textAlign: "center",
                                }}
                            >
                                {pending ? null : state?.message}
                            </div>
                        </form>
                    )}

                    {locked && match.predictedScore?.isPredicted && (
                        <div
                            style={{
                                marginTop: 16,
                                padding: "12px 14px",
                                background: "var(--paper)",
                                borderRadius: 6,
                                textAlign: "center",
                                fontSize: 13,
                                color: "var(--ink2)",
                            }}
                        >
                            {t("match.lockedPick", { home: match.predictedScore.home, away: match.predictedScore.away })}
                            {isLive && regHome !== null && regAway !== null && (
                                <div style={{ marginTop: 6, fontSize: 14, color: "var(--ink)" }}>
                                    {t("match.liveEarning")}{" "}
                                    <strong style={{ color: "var(--brand)" }}>
                                        {t("match.predictionPoints", {
                                            pts: calculatePoints(match.predictedScore, { home: regHome, away: regAway }),
                                        })}
                                    </strong>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Crowd */}
                <div
                    style={{
                        marginTop: 16,
                        background: "var(--card)",
                        border: "1px solid var(--line)",
                        padding: 20,
                        borderRadius: 10,
                    }}
                >
                    <h2
                        className="uppercase"
                        style={{
                            fontSize: 12,
                            fontWeight: 700,
                            letterSpacing: 0.5,
                            color: "var(--ink2)",
                            marginBottom: 12,
                        }}
                    >
                        {t("match.crowdPicks")}
                    </h2>
                    <CrowdBars buckets={crowd} />
                </div>

                {/* The Tape: Form + H2H */}
                <div style={{ marginTop: 24 }}>
                    <SectionHead title={t("match.tape")} chip={t("match.formH2H")} />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <FormTile team={match.homeTeam} form={homeForm} />
                        <FormTile team={match.awayTeam} form={awayForm} />
                    </div>
                    <div style={{ marginTop: 12 }}>
                        <H2HTile homeTeam={match.homeTeam} awayTeam={match.awayTeam} h2h={h2h} />
                    </div>
                </div>

                <div style={{ marginTop: 24, fontSize: 12, color: "var(--ink2)", textAlign: "center" }}>
                    {t("match.footer", { season, competition: match.competition.name })}
                </div>
            </div>
        </div>
    );
}

function TeamHero({
    team,
    wdl,
    form,
    reverse = false,
}: {
    team: Match["homeTeam"];
    wdl: { w: number; d: number; l: number };
    form: FormResult[];
    reverse?: boolean;
}) {
    const t = useTranslations("match");
    return (
        <div
            className="flex flex-col items-center"
            style={{ gap: 12, order: reverse ? 1 : 0 }}
        >
            <div
                className="flex items-center justify-center w-[52px] h-[52px] sm:w-[68px] sm:h-[68px]"
                style={{
                    background: "var(--plate)",
                    color: "var(--plate-ink)",
                    borderRadius: 6,
                    border: "1px solid var(--line)",
                }}
            >
                {team.crest ? (
                    <Image src={team.crest} alt="" width={48} height={48} className="w-[38px] h-[38px] sm:w-12 sm:h-12" style={{ objectFit: "contain" }} />
                ) : (
                    <span className="font-display text-lg sm:text-2xl" style={{ fontWeight: 800 }}>
                        {(team.tla || team.name || "?").slice(0, 2)}
                    </span>
                )}
            </div>
            <div
                className="font-display text-base sm:text-xl"
                style={{ fontWeight: 700, textAlign: "center" }}
            >
                {team.name}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink2)" }}>
                {t("wdl", { w: wdl.w, d: wdl.d, l: wdl.l })}
            </div>
            <FormRibbon results={form} />
        </div>
    );
}

function FormTile({ team, form }: { team: Match["homeTeam"]; form: TeamFormResult[] }) {
    const t = useTranslations("match");
    return (
        <div
            style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                padding: 16,
            }}
        >
            <h3
                className="uppercase"
                style={{ fontSize: 12, color: "var(--ink2)", fontWeight: 700, letterSpacing: 0.5 }}
            >
                {t("lastFive", { team: team.name })}
            </h3>
            {form.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--ink2)", marginTop: 10 }}>
                    {t("noRecentResults")}
                </div>
            ) : (
                <div style={{ marginTop: 10 }}>
                    {form.map((f) => (
                        <div
                            key={f.matchId}
                            className="flex items-center justify-between"
                            style={{
                                padding: "6px 0",
                                borderTop: "1px solid var(--line-soft)",
                                fontSize: 13,
                            }}
                        >
                            <span style={{ color: "var(--ink2)" }}>{t(f.isHome ? "homeOpponent" : "awayOpponent", { opponent: f.opponent })}</span>
                            <span className="flex items-center" style={{ gap: 8 }}>
                                <span className="font-display" style={{ fontWeight: 700 }}>
                                    {f.scored}–{f.conceded}
                                </span>
                                <span
                                    className="font-display uppercase"
                                    style={{
                                        width: 18,
                                        height: 18,
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        borderRadius: 3,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        color:
                                            f.result === "W" ? "var(--win-ink)" : f.result === "L" ? "var(--loss-ink)" : "var(--ink2)",
                                        background:
                                            f.result === "W" ? "var(--win-soft)" : f.result === "L" ? "var(--loss-soft)" : "var(--line)",
                                    }}
                                >
                                    {t(`result.${f.result}`)}
                                </span>
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function H2HTile({
    homeTeam,
    awayTeam,
    h2h,
}: {
    homeTeam: Match["homeTeam"];
    awayTeam: Match["awayTeam"];
    h2h: Match[];
}) {
    const t = useTranslations("match");
    const tCommon = useTranslations("common");
    return (
        <div
            style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                padding: 16,
            }}
        >
            <h3
                className="uppercase"
                style={{ fontSize: 12, color: "var(--ink2)", fontWeight: 700, letterSpacing: 0.5 }}
            >
                {t("h2h")}
            </h3>
            {h2h.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--ink2)", marginTop: 10 }}>
                    {t("noH2H")}
                </div>
            ) : (
                <div style={{ marginTop: 10 }}>
                    {h2h.map((m) => (
                        <div
                            key={m.id}
                            className="flex items-center justify-between"
                            style={{
                                padding: "6px 0",
                                borderTop: "1px solid var(--line-soft)",
                                fontSize: 13,
                            }}
                        >
                            <span style={{ color: "var(--ink2)" }}>
                                {m.homeTeam.id === homeTeam.id ? homeTeam.name : awayTeam.name}
                                {` ${tCommon("vs")} `}
                                {m.awayTeam.id === homeTeam.id ? homeTeam.name : awayTeam.name}
                            </span>
                            <span className="font-display" style={{ fontWeight: 700 }}>
                                {m.score.regularTime.home ?? m.score.fullTime.home}–{m.score.regularTime.away ?? m.score.fullTime.away}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
