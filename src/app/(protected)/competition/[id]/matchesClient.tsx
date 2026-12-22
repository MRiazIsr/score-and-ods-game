"use client";

import { Competition, Match, MatchdayTab, tabKey } from "@/app/server/modules/competitions/types";
import Image from "next/image";
import { useState, useEffect, useCallback, useTransition, useRef, useMemo } from "react";
import { useTranslations } from "next-intl";
import { getCompetitionMatches } from "@/app/actions/matches";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { Chip } from "@/app/client/components/stadium/Chip";
import { MatchCardCompact } from "@/app/client/components/stadium/MatchCardCompact";
import { stageLabel } from "@/app/client/lib/stageLabel";
import type { TeamFormResult } from "@/app/server/services/auth/CompetitionsService";

interface Props {
    competition: Competition;
    matchTabs: MatchdayTab[];
}

function defaultTab(tabs: MatchdayTab[], activeMatchDay: number): MatchdayTab | null {
    const md = tabs.find(
        (t) => t.kind === "matchday" && t.matchday === activeMatchDay,
    );
    if (md) return md;
    return tabs[0] ?? null;
}

export default function MatchesClient({ competition, matchTabs }: Props) {
    const t = useTranslations();
    const [selectedTab, setSelectedTab] = useState<MatchdayTab | null>(() =>
        defaultTab(matchTabs, competition.activeMatchDay),
    );
    const [matches, setMatches] = useState<Match[]>([]);
    const [formByTeam, setFormByTeam] = useState<Record<number, TeamFormResult[]>>({});
    const [pending, startTransition] = useTransition();
    // Monotonic id of the latest tab request: stale responses are discarded.
    const requestIdRef = useRef(0);

    const tabsContainerRef = useRef<HTMLDivElement>(null);
    const activeTabRef = useRef<HTMLButtonElement>(null);
    const initialCenterDone = useRef(false);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const selectTab = useCallback(
        (tab: MatchdayTab) => {
            setSelectedTab(tab);
            const requestId = ++requestIdRef.current;
            startTransition(async () => {
                try {
                    const data = await getCompetitionMatches(competition.id, tab);
                    if (requestId !== requestIdRef.current) return;
                    setMatches(data?.matches ?? []);
                    setFormByTeam(data?.formByTeam ?? {});
                } catch {
                    if (requestId !== requestIdRef.current) return;
                    // The fixture list must never outlive the tab it belongs to:
                    // drop it so the empty state renders under the new highlight
                    // instead of the previous matchday's editable cards. Clicking
                    // the tab again retries.
                    setMatches([]);
                    setFormByTeam({});
                }
            });
        },
        [competition.id],
    );

    useEffect(() => {
        if (selectedTab) selectTab(selectedTab);
        // We only run this on mount and when the tabs list semantically changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const el = tabsContainerRef.current;
        if (!el) return;
        const update = () => {
            setCanScrollLeft(el.scrollLeft > 2);
            setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
        };
        update();
        el.addEventListener("scroll", update, { passive: true });
        window.addEventListener("resize", update);
        return () => {
            el.removeEventListener("scroll", update);
            window.removeEventListener("resize", update);
        };
    }, [matchTabs.length]);

    useEffect(() => {
        if (!selectedTab) return;
        const isActive =
            selectedTab.kind === "matchday" &&
            selectedTab.matchday === competition.activeMatchDay;
        if (!isActive) return;
        const container = tabsContainerRef.current;
        const target = activeTabRef.current;
        if (!container || !target) return;
        const left =
            target.offsetLeft - (container.clientWidth / 2 - target.clientWidth / 2);
        container.scrollTo({
            left: Math.max(0, left),
            behavior: initialCenterDone.current ? "auto" : "instant",
        });
        initialCenterDone.current = true;
    }, [selectedTab, competition.activeMatchDay]);

    const scrollTabs = (direction: -1 | 1) => {
        const el = tabsContainerRef.current;
        if (!el) return;
        el.scrollBy({ left: direction * el.clientWidth * 0.8 });
    };

    const onActiveBack = () => {
        const md = matchTabs.find(
            (x) => x.kind === "matchday" && x.matchday === competition.activeMatchDay,
        );
        if (md) selectTab(md);
    };

    const tabsToRender = matchTabs;
    const selectedKey = selectedTab ? tabKey(selectedTab) : null;
    const activeKey = `md:${competition.activeMatchDay}`;

    const headerChip = useMemo(() => {
        if (!selectedTab) return null;
        if (selectedTab.kind === "matchday") {
            return t("competition.matchday", { matchday: selectedTab.matchday });
        }
        return stageLabel(t, selectedTab.stage);
    }, [selectedTab, t]);

    return (
        <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <div
                className="flex flex-col md:flex-row md:items-end md:justify-between gap-4"
                style={{ marginBottom: 24 }}
            >
                <div className="flex items-center gap-4">
                    <div
                        className="flex items-center justify-center w-[52px] h-[52px] sm:w-[68px] sm:h-[68px] flex-shrink-0"
                        style={{
                            background: "var(--plate-raised)",
                            border: "1px solid var(--line)",
                            borderRadius: 12,
                        }}
                    >
                        <Image
                            src={competition.emblem}
                            alt=""
                            width={48}
                            height={48}
                            className="object-contain w-auto h-9 sm:h-12"
                        />
                    </div>
                    <div>
                        <div
                            className="uppercase"
                            style={{
                                fontSize: 12,
                                fontWeight: 700,
                                letterSpacing: 0.6,
                                color: "var(--ink2)",
                            }}
                        >
                            {t("competition.matchPredictionLabel", {
                                code: competition.code || competition.type,
                            })}
                        </div>
                        <h1
                            className="font-display text-[24px] sm:text-[32px]"
                            style={{
                                fontWeight: 700,
                                letterSpacing: -0.8,
                                marginTop: 2,
                            }}
                        >
                            {competition.name}
                        </h1>
                    </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    {headerChip && <Chip tone="brand">{headerChip}</Chip>}
                    <Chip>{t("competition.lockInReminder")}</Chip>
                    {selectedKey !== activeKey && matchTabs.some((tab) => tabKey(tab) === activeKey) && (
                        <button
                            type="button"
                            onClick={onActiveBack}
                            className="inline-flex items-center gap-1 font-sans uppercase"
                            style={{
                                padding: "2px 7px",
                                borderRadius: 3,
                                background: "transparent",
                                border: "1px solid var(--brand-ink)",
                                color: "var(--brand-ink)",
                                fontSize: 12,
                                fontWeight: 700,
                                letterSpacing: 0.6,
                                cursor: "pointer",
                                fontFamily: "inherit",
                                lineHeight: 1.4,
                            }}
                        >
                            <span aria-hidden="true" style={{ fontSize: 12, lineHeight: 1 }}>
                                ←
                            </span>
                            {t("competition.backToMD", { md: competition.activeMatchDay })}
                        </button>
                    )}
                </div>
            </div>

            <div style={{ marginBottom: 20 }}>
                <div style={{ position: "relative" }}>
                    <div
                        ref={tabsContainerRef}
                        className="md-tabs-scroll motion-safe:scroll-smooth"
                        role="group"
                        aria-label={t("aria.rounds")}
                        style={{
                            display: "flex",
                            gap: 6,
                            overflowX: "auto",
                            scrollPaddingInline: 40, // the fades at the edges
                            padding: "4px 2px",
                        }}
                    >
                        {tabsToRender.map((tab) => {
                            const key = tabKey(tab);
                            const isSelected = key === selectedKey;
                            const isCurrent = key === activeKey;
                            const isPlayed =
                                tab.kind === "matchday" &&
                                tab.matchday < competition.activeMatchDay;

                            let bg: string;
                            let color: string;
                            let borderColor: string;
                            if (isSelected) {
                                bg = "var(--brand-fill)";
                                color = "var(--on-fill)";
                                borderColor = "var(--brand-fill)";
                            } else if (isPlayed) {
                                bg = "var(--line)";
                                color = "var(--ink2)";
                                borderColor = "transparent";
                            } else if (isCurrent) {
                                bg = "var(--card)";
                                color = "var(--brand)";
                                borderColor = "var(--brand)";
                            } else {
                                bg = "var(--card)";
                                color = "var(--ink2)";
                                borderColor = "var(--line)";
                            }

                            const label =
                                tab.kind === "matchday"
                                    ? t("competition.mdLabel", { md: tab.matchday })
                                    : stageLabel(t, tab.stage);

                            return (
                                <button
                                    key={key}
                                    ref={isCurrent ? activeTabRef : undefined}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => selectTab(tab)}
                                    // browsers leave a half-visible tab where it is
                                    onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
                                    className="uppercase"
                                    style={{
                                        padding: "8px 14px",
                                        background: bg,
                                        color,
                                        border: `1px solid ${borderColor}`,
                                        borderRadius: 6,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        letterSpacing: 0.4,
                                        cursor: "pointer",
                                        fontFamily: "inherit",
                                        whiteSpace: "nowrap",
                                        transition: "all 0.15s",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        flexShrink: 0,
                                    }}
                                >
                                    {label}
                                    {isCurrent && (
                                        <span
                                            style={{
                                                width: 6,
                                                height: 6,
                                                borderRadius: 999,
                                                background: "var(--brand-ink)",
                                                display: "inline-block",
                                            }}
                                        >
                                            <span className="sr-only">{t("aria.currentRound")}</span>
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {canScrollLeft && (
                        <div
                            style={{
                                position: "absolute",
                                top: 0,
                                bottom: 0,
                                left: 0,
                                width: 36,
                                pointerEvents: "none",
                                background:
                                    "linear-gradient(to right, var(--paper), transparent)",
                            }}
                        />
                    )}
                    {canScrollRight && (
                        <div
                            style={{
                                position: "absolute",
                                top: 0,
                                bottom: 0,
                                right: 0,
                                width: 36,
                                pointerEvents: "none",
                                background:
                                    "linear-gradient(to left, var(--paper), transparent)",
                            }}
                        />
                    )}

                    {canScrollLeft && (
                        <button
                            type="button"
                            onClick={() => scrollTabs(-1)}
                            aria-label={t("aria.scrollLeft")}
                            className="hidden items-center justify-center md:flex"
                            style={{
                                position: "absolute",
                                top: "50%",
                                left: 2,
                                transform: "translateY(-50%)",
                                width: 26,
                                height: 26,
                                borderRadius: 999,
                                background: "var(--card)",
                                border: "1px solid var(--line)",
                                cursor: "pointer",
                                color: "var(--ink)",
                                fontSize: 14,
                                lineHeight: 1,
                                padding: 0,
                                boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
                                fontFamily: "inherit",
                            }}
                        >
                            ‹
                        </button>
                    )}
                    {canScrollRight && (
                        <button
                            type="button"
                            onClick={() => scrollTabs(1)}
                            aria-label={t("aria.scrollRight")}
                            className="hidden items-center justify-center md:flex"
                            style={{
                                position: "absolute",
                                top: "50%",
                                right: 2,
                                transform: "translateY(-50%)",
                                width: 26,
                                height: 26,
                                borderRadius: 999,
                                background: "var(--card)",
                                border: "1px solid var(--line)",
                                cursor: "pointer",
                                color: "var(--ink)",
                                fontSize: 14,
                                lineHeight: 1,
                                padding: 0,
                                boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
                                fontFamily: "inherit",
                            }}
                        >
                            ›
                        </button>
                    )}
                </div>
            </div>

            {/* Any tab switch in flight shows the spinner, not just the first load:
                the highlighted tab and the fixtures below it must always agree. */}
            {pending ? (
                <Spinner />
            ) : matches.length === 0 ? (
                <div
                    style={{
                        background: "var(--card)",
                        border: "1px dashed var(--line)",
                        borderRadius: 8,
                        padding: "24px 20px",
                        textAlign: "center",
                        fontSize: 13,
                        color: "var(--ink2)",
                    }}
                >
                    {t("competition.noFixtures")}
                </div>
            ) : (
                <div className="grid gap-3">
                    {matches.map((match) => (
                        <MatchCardCompact
                            key={match.id}
                            match={match}
                            homeForm={formByTeam[match.homeTeam.id] ?? []}
                            awayForm={formByTeam[match.awayTeam.id] ?? []}
                            mode="predict"
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
