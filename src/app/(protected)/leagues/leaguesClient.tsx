"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import type { Competition, Match } from "@/app/server/modules/competitions/types";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { SportToggle, type Sport } from "@/app/client/components/stadium/SportToggle";
import { LeaguesSidebar } from "@/app/client/components/stadium/LeaguesSidebar";

export interface LeagueSummary {
    competition: Competition;
    season: number;
    fixturesCount: number;
    userPoints: number;
    nextFixtures: Match[];
}

interface LeaguesClientProps {
    leagues: LeagueSummary[];
}

const TAB_KEYS = ["all", "football", "hockey", "cups", "private"] as const;
type Tab = (typeof TAB_KEYS)[number];

function useFormatKickoff() {
    const locale = useLocale();
    return (utcDate: string, timeZone?: string) => {
        const d = new Date(utcDate);
        return d.toLocaleDateString(locale === "ru" ? "ru-RU" : "en-GB", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone,
        });
    };
}

export default function LeaguesClient({ leagues }: LeaguesClientProps) {
    const t = useTranslations();
    const [sport, setSport] = useState<Sport>("football");
    const [tab, setTab] = useState<Tab>("all");
    const [activeId, setActiveId] = useState<number | null>(leagues[0]?.competition.id ?? null);

    const filtered = leagues.filter((l) => {
        if (tab === "all" || tab === "football") return true;
        if (tab === "cups") return l.competition.type === "CUP";
        return false;
    });

    const tabLabels: Record<Tab, string> = {
        all: t("leagues.tabs.all"),
        football: t("leagues.tabs.football"),
        hockey: t("leagues.tabs.hockey"),
        cups: t("leagues.tabs.cups"),
        private: t("leagues.tabs.private"),
    };

    const active = filtered.find((l) => l.competition.id === activeId) ?? filtered[0] ?? null;

    return (
        <div style={{ background: "var(--paper)", minHeight: "calc(100vh - 56px)" }}>
            <div className="mx-auto max-w-[1200px] px-4 pt-6 md:px-6">
                <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
                    <SportToggle value={sport} onChange={setSport} />
                    <Link
                        href="/dashboard"
                        className="uppercase"
                        style={{
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: 0.4,
                            color: "var(--ink2)",
                            textDecoration: "none",
                        }}
                    >
                        {t("action.backToDashboard")}
                    </Link>
                </div>

                <div>
                    <div
                        className="uppercase"
                        style={{
                            fontSize: 10,
                            color: "var(--ink2)",
                            fontWeight: 700,
                            letterSpacing: 0.6,
                        }}
                    >
                        {t("leagues.browse")}
                    </div>
                    <div
                        className="font-display text-[30px] sm:text-[40px]"
                        style={{ fontWeight: 800, letterSpacing: -1.2, marginTop: 4 }}
                    >
                        {t("leagues.heading")}
                    </div>
                    <div
                        style={{
                            fontSize: 13,
                            color: "var(--ink2)",
                            marginTop: 4,
                            maxWidth: 620,
                        }}
                    >
                        {t("leagues.description")}
                    </div>
                </div>

                <div
                    className="md-tabs-scroll flex gap-1 overflow-x-auto"
                    style={{
                        borderBottom: "1px solid var(--line)",
                        marginTop: 20,
                    }}
                >
                    {TAB_KEYS.map((tabKey) => {
                        const isActive = tab === tabKey;
                        const disabled = tabKey === "hockey" || tabKey === "private";
                        return (
                            <button
                                key={tabKey}
                                type="button"
                                onClick={() => !disabled && setTab(tabKey)}
                                disabled={disabled}
                                className="flex-shrink-0 whitespace-nowrap"
                                style={{
                                    padding: "10px 14px",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    color: isActive ? "var(--ink)" : disabled ? "var(--disabled-ink)" : "var(--ink2)",
                                    background: "transparent",
                                    border: "none",
                                    borderBottom: `2px solid ${isActive ? "var(--brand)" : "transparent"}`,
                                    marginBottom: -1,
                                    cursor: disabled ? "not-allowed" : "pointer",
                                    fontFamily: "inherit",
                                }}
                                title={disabled ? t("common.comingSoon") : undefined}
                            >
                                {tabLabels[tabKey]}
                                {disabled && (
                                    <span
                                        className="uppercase"
                                        style={{
                                            marginLeft: 6,
                                            fontSize: 8,
                                            fontWeight: 700,
                                            letterSpacing: 0.5,
                                            padding: "1px 4px",
                                            borderRadius: 2,
                                            background: "var(--line)",
                                            color: "var(--ink2)",
                                        }}
                                    >
                                        {t("common.soon")}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div
                className="mx-auto grid max-w-[1200px] grid-cols-1 items-start gap-5 px-4 py-6 md:grid-cols-[1fr_1.1fr] md:px-6"
            >
                <div>
                    <div
                        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                    >
                        {filtered.map((l) => (
                            <LeagueTile
                                key={l.competition.id}
                                league={l}
                                active={l.competition.id === (active?.competition.id ?? -1)}
                                onClick={() => setActiveId(l.competition.id)}
                            />
                        ))}
                    </div>

                    <div style={{ marginTop: 20 }}>
                        <SectionHead title={t("leagues.privateLeagues")} chip={t("common.preview")} />
                        <LeaguesSidebar />
                    </div>
                </div>

                {active && <LeagueDetailPane league={active} />}
            </div>
        </div>
    );
}

function LeagueTile({
    league,
    active,
    onClick,
}: {
    league: LeagueSummary;
    active: boolean;
    onClick: () => void;
}) {
    const t = useTranslations();
    const { competition } = league;

    return (
        <button
            type="button"
            onClick={onClick}
            style={{
                background: active ? "var(--ink)" : "var(--card)",
                color: active ? "var(--on-fill)" : "var(--ink)",
                border: `1px solid ${active ? "var(--ink)" : "var(--line)"}`,
                borderRadius: 8,
                padding: "16px",
                cursor: "pointer",
                textAlign: "left",
                fontFamily: "inherit",
            }}
        >
            <div className="flex items-center" style={{ gap: 10 }}>
                <div
                    style={{
                        width: 38,
                        height: 38,
                        borderRadius: 4,
                        background: "var(--paper)",
                        color: "var(--ink)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                    }}
                >
                    {competition.emblem ? (
                        <Image
                            src={competition.emblem}
                            alt={competition.name}
                            width={28}
                            height={28}
                            style={{ objectFit: "contain" }}
                        />
                    ) : (
                        <span className="font-display" style={{ fontWeight: 800, fontSize: 14 }}>
                            {competition.code?.slice(0, 1) ?? "?"}
                        </span>
                    )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                        className="font-display"
                        style={{ fontSize: 14, fontWeight: 700, letterSpacing: -0.2 }}
                    >
                        {competition.name}
                    </div>
                    <div
                        className="uppercase"
                        style={{
                            fontSize: 10,
                            color: active ? "var(--on-fill-55)" : "var(--ink2)",
                            marginTop: 2,
                            letterSpacing: 0.3,
                            fontWeight: 600,
                        }}
                    >
                        {competition.code || competition.type} · {t("competition.mdLabel", { md: competition.activeMatchDay || "—" })}
                    </div>
                </div>
            </div>
            <div
                className="flex items-center justify-between"
                style={{ marginTop: 12 }}
            >
                <span
                    className="uppercase"
                    style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: active ? "var(--on-fill-65)" : "var(--ink2)",
                        letterSpacing: 0.4,
                    }}
                >
                    {t("leagues.fixtureCount", { count: league.fixturesCount })}
                </span>
                <span
                    className="uppercase"
                    style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: active ? "var(--on-fill)" : "var(--brand)",
                        background: active ? "var(--on-fill-12)" : "var(--brand-soft)",
                        padding: "3px 7px",
                        borderRadius: 3,
                        letterSpacing: 0.4,
                    }}
                >
                    {t("leagues.joined")}
                </span>
            </div>
        </button>
    );
}

function LeagueDetailPane({ league }: { league: LeagueSummary }) {
    const t = useTranslations();
    const formatKickoff = useFormatKickoff();
    const { competition, userPoints, fixturesCount, nextFixtures } = league;

    return (
        <div
            style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                padding: "20px 22px",
            }}
        >
            <div
                className="flex items-center"
                style={{
                    gap: 14,
                    paddingBottom: 16,
                    borderBottom: "1px solid var(--line)",
                }}
            >
                <div
                    style={{
                        width: 60,
                        height: 60,
                        borderRadius: 6,
                        background: "var(--paper)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                    }}
                >
                    {competition.emblem ? (
                        <Image
                            src={competition.emblem}
                            alt={competition.name}
                            width={46}
                            height={46}
                            style={{ objectFit: "contain" }}
                        />
                    ) : (
                        <span className="font-display" style={{ fontWeight: 800, fontSize: 22 }}>
                            {competition.code?.slice(0, 1) ?? "?"}
                        </span>
                    )}
                </div>
                <div style={{ flex: 1 }}>
                    <div
                        className="uppercase"
                        style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: "var(--ink2)",
                            letterSpacing: 0.5,
                        }}
                    >
                        {competition.code || competition.type} · {t("competition.matchday", { matchday: competition.activeMatchDay || "—" })}
                    </div>
                    <div
                        className="font-display"
                        style={{
                            fontSize: 24,
                            fontWeight: 800,
                            letterSpacing: -0.6,
                            marginTop: 2,
                        }}
                    >
                        {competition.name}
                    </div>
                </div>
                <Link
                    href={`/competition/${competition.id}`}
                    className="uppercase"
                    style={{
                        padding: "9px 16px",
                        background: "var(--brand)",
                        color: "var(--on-fill)",
                        border: "none",
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        letterSpacing: 0.4,
                        textDecoration: "none",
                    }}
                >
                    {t("action.openArrow")}
                </Link>
            </div>

            <div
                className="grid"
                style={{
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 12,
                    padding: "16px 0",
                    borderBottom: "1px solid var(--line)",
                }}
            >
                <Stat label={t("stats.fixtures")} value={String(fixturesCount)} />
                <Stat label={t("stats.matchdays")} value={String(competition.matchDays?.length ?? 0)} />
                <Stat label={t("stats.yourPoints")} value={String(userPoints)} />
            </div>

            <div style={{ padding: "16px 0 6px" }}>
                <div
                    className="uppercase"
                    style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: "var(--ink2)",
                        letterSpacing: 0.5,
                        marginBottom: 10,
                    }}
                >
                    {t("competition.nextFixtures", { name: competition.name })}
                </div>
                {nextFixtures.length === 0 ? (
                    <div style={{ fontSize: 12, color: "var(--ink2)", padding: "12px 0" }}>
                        {t("competition.noFixtures")}
                    </div>
                ) : (
                    nextFixtures.map((m, i) => (
                        <Link
                            key={m.id}
                            href={`/match/${m.id}`}
                            className="flex items-center"
                            style={{
                                gap: 10,
                                padding: "10px 0",
                                borderTop: i ? "1px solid var(--line)" : "none",
                                textDecoration: "none",
                                color: "inherit",
                            }}
                        >
                            <div
                                className="font-display uppercase"
                                style={{
                                    fontSize: 10,
                                    color: "var(--ink2)",
                                    width: 100,
                                    fontWeight: 600,
                                    letterSpacing: 0.3,
                                    flexShrink: 0,
                                }}
                            >
                                <LocalTime format={(tz) => formatKickoff(m.utcDate, tz)} />
                            </div>
                            <div className="flex items-center" style={{ gap: 8, flex: 1, minWidth: 0 }}>
                                <span
                                    style={{
                                        fontSize: 12,
                                        fontWeight: 600,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                    }}
                                >
                                    {m.homeTeam.name}
                                </span>
                                <span style={{ fontSize: 10, color: "var(--ink2)" }}>{t("common.vs")}</span>
                                <span
                                    style={{
                                        fontSize: 12,
                                        fontWeight: 600,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                    }}
                                >
                                    {m.awayTeam.name}
                                </span>
                            </div>
                            {m.predictedScore?.isPredicted ? (
                                <span
                                    className="font-display uppercase"
                                    style={{
                                        fontSize: 10,
                                        fontWeight: 700,
                                        color: "var(--brand)",
                                        background: "var(--brand-soft)",
                                        padding: "3px 7px",
                                        borderRadius: 3,
                                        letterSpacing: 0.3,
                                    }}
                                >
                                    {m.predictedScore.home}–{m.predictedScore.away}
                                </span>
                            ) : (
                                <span
                                    className="uppercase"
                                    style={{
                                        fontSize: 10,
                                        fontWeight: 700,
                                        color: "var(--ink2)",
                                        letterSpacing: 0.3,
                                    }}
                                >
                                    {t("action.open")}
                                </span>
                            )}
                        </Link>
                    ))
                )}
            </div>
        </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <div
                className="uppercase"
                style={{ fontSize: 9, fontWeight: 700, color: "var(--ink2)", letterSpacing: 0.5 }}
            >
                {label}
            </div>
            <div
                className="font-display"
                style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.6, marginTop: 2 }}
            >
                {value}
            </div>
        </div>
    );
}
