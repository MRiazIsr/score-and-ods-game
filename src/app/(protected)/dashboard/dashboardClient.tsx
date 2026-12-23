"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Match } from "@/app/server/modules/competitions/types";
import type { DashboardFeed, UserStats } from "@/app/server/services/auth/DashboardService";
import { StatCard } from "@/app/client/components/stadium/StatCard";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import { isPredictionOpen } from "@/app/client/lib/isPredictionOpen";
import { timeUntil } from "@/app/client/lib/timeUntil";
import { MatchCardCompact } from "@/app/client/components/stadium/MatchCardCompact";
import { LeaguesSidebar, type FriendLeague } from "@/app/client/components/stadium/LeaguesSidebar";

interface DashboardClientProps {
    feed: DashboardFeed;
    stats: UserStats;
    friendLeagues: FriendLeague[];
}

export default function DashboardClient({ feed, stats, friendLeagues }: DashboardClientProps) {
    const t = useTranslations();
    const { live, upcoming, settled, formByTeam } = feed;
    const formFor = (teamId: number) => formByTeam[teamId] ?? [];

    // The queue is fixed on arrival, so the match just predicted stays in place (with its
    // confirmation) until the player moves on, although the refreshed feed drops it from the open ones.
    const router = useRouter();
    const [queue] = useState(() => upcoming.filter((m) => isPredictionOpen(m) && !m.predictedScore?.isPredicted));
    const [savedIds, setSavedIds] = useState<number[]>([]);
    const [currentId, setCurrentId] = useState(queue[0]?.id);
    const onSaved = useCallback(
        (id: number) => {
            setSavedIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
            router.refresh();
        },
        [router],
    );
    const current = queue.find((m) => m.id === currentId);
    const left = queue.filter((m) => !savedIds.includes(m.id));
    const isNewcomer = stats.settledPicks === 0;
    const showNextPick = upcoming.length > 0;
    const listed = upcoming.filter((m) => m.id !== current?.id);

    return (
        <div
            style={{
                background: "var(--paper)",
                minHeight: "calc(100vh - 56px)",
                paddingBottom: 48,
            }}
        >
            <div className="mx-auto max-w-[1200px] px-4 pt-6 md:px-6">
                <h1 className="sr-only">{t("nav.dashboard")}</h1>
                <div className={`grid items-start gap-5 ${showNextPick ? "lg:grid-cols-[1.4fr_1fr]" : ""}`}>
                    {showNextPick && (
                        <section className={isNewcomer ? "max-lg:order-2" : ""}>
                            <SectionHead
                                title={t("dashboard.nextPick.heading")}
                                chip={left.length ? t("dashboard.nextPick.left", { count: left.length }) : undefined}
                            />
                            {current ? (
                                <NextPick
                                    match={current}
                                    homeForm={formFor(current.homeTeam.id)}
                                    awayForm={formFor(current.awayTeam.id)}
                                    saved={savedIds.includes(current.id)}
                                    onSaved={onSaved}
                                    onNext={left.length ? () => setCurrentId(left[0].id) : undefined}
                                />
                            ) : (
                                <AllDone />
                            )}
                        </section>
                    )}
                    {isNewcomer ? (
                        <Welcome />
                    ) : (
                        <div className={`grid grid-cols-2 gap-2.5 md:grid-cols-[1.4fr_1fr_1fr_1fr] ${showNextPick ? "lg:grid-cols-2" : ""}`}>
                    <StatCard
                        hero
                        label={t("stats.totalPoints")}
                        value={stats.total}
                        sub={t("stats.trackedMatches", {
                            count: live.length + upcoming.length + settled.length,
                        })}
                    />
                    <StatCard
                        label={t("stats.weekly")}
                        value={`+${stats.weekly}`}
                        sub={t("stats.weeklyDescription")}
                    />
                    <StatCard
                        label={t("stats.streak")}
                        value={`${stats.streak}${stats.streak > 0 ? " 🔥" : ""}`}
                        sub={stats.streak > 0 ? t("stats.streakActive") : t("stats.streakInactive")}
                    />
                    <StatCard
                        label={t("stats.hitRate")}
                        value={`${stats.hitRate}%`}
                        sub={t("stats.hitRateDescription")}
                    />
                        </div>
                    )}
                </div>
            </div>

            <div
                className="mx-auto grid max-w-[1200px] grid-cols-1 items-start gap-5 px-4 py-6 md:grid-cols-[1fr_300px] md:px-6"
            >
                <div>
                    {live.length > 0 && (
                        <>
                            <SectionHead
                                title={t("dashboard.liveNow")}
                                chip={t("dashboard.liveCount", { count: live.length })}
                            />
                            <div className="grid" style={{ gap: 10, marginBottom: 20 }}>
                                {live.map((m) => (
                                    <MatchCardCompact
                                        key={m.id}
                                        match={m}
                                        homeForm={formFor(m.homeTeam.id)}
                                        awayForm={formFor(m.awayTeam.id)}
                                    />
                                ))}
                            </div>
                        </>
                    )}

                    {(listed.length > 0 || upcoming.length === 0) && <SectionHead
                        title={t("dashboard.upcoming")}
                        chip={
                            listed.length
                                ? t("dashboard.upcomingCount", { count: listed.length })
                                : t("dashboard.nothingScheduled")
                        }
                    />}
                    {listed.length > 0 ? (
                        <div className="grid" style={{ gap: 10 }}>
                            {listed.map((m) => (
                                <MatchCardCompact
                                    key={m.id}
                                    match={m}
                                    homeForm={formFor(m.homeTeam.id)}
                                    awayForm={formFor(m.awayTeam.id)}
                                />
                            ))}
                        </div>
                    ) : (
                        upcoming.length === 0 && <EmptyState message={t("dashboard.emptyUpcoming")} />
                    )}

                    {settled.length > 0 && (
                        <>
                            <div style={{ height: 28 }} />
                            <SectionHead
                                title={t("dashboard.recentlySettled")}
                                chip={t("dashboard.settledCount", { count: settled.length })}
                            />
                            <div className="grid" style={{ gap: 10 }}>
                                {settled.map((m) => (
                                    <MatchCardCompact
                                        key={m.id}
                                        match={m}
                                        homeForm={formFor(m.homeTeam.id)}
                                        awayForm={formFor(m.awayTeam.id)}
                                    />
                                ))}
                            </div>
                        </>
                    )}
                </div>

                <div>
                    <div aria-hidden className="hidden md:block" style={{ visibility: "hidden" }}>
                        <SectionHead title="—" chip="—" />
                    </div>
                    <div className="grid" style={{ gap: 16, alignContent: "start" }}>
                        <LeaguesSidebar leagues={friendLeagues} />
                    </div>
                </div>
            </div>
        </div>
    );
}

function NextPick({
    match,
    homeForm,
    awayForm,
    saved,
    onSaved,
    onNext,
}: {
    match: Match;
    homeForm: DashboardFeed["formByTeam"][number];
    awayForm: DashboardFeed["formByTeam"][number];
    saved: boolean;
    onSaved: (id: number) => void;
    onNext?: () => void;
}) {
    const t = useTranslations("dashboard.nextPick");
    const locale = useLocale();
    const ref = useRef<HTMLDivElement>(null);
    return (
        <div ref={ref} tabIndex={-1} className="grid gap-2.5">
            <MatchCardCompact
                key={match.id}
                match={match}
                homeForm={homeForm}
                awayForm={awayForm}
                mode="predict"
                onSaved={onSaved}
            />
            {!saved && (
                <div style={{ fontSize: 13, color: "var(--ink2)" }}>
                    {/* the server can't know "now" for the viewer: the text appears after hydration */}
                    <LocalTime format={(tz) => (tz ? "–" : t("closes", { time: timeUntil(match.utcDate, locale) }))} />
                </div>
            )}
            {saved && onNext && (
                <button
                    type="button"
                    onClick={() => {
                        onNext();
                        ref.current?.focus(); // this button goes away
                    }}
                    style={{
                        padding: "12px 18px",
                        background: "var(--brand-fill)",
                        color: "var(--on-fill)",
                        border: "none",
                        borderRadius: 6,
                        fontSize: 14,
                        fontWeight: 700,
                    }}
                >
                    {t("next")}
                </button>
            )}
            {saved && !onNext && <AllDone />}
        </div>
    );
}

function AllDone() {
    const t = useTranslations("dashboard.nextPick");
    return (
        <div style={{ background: "var(--win-soft)", color: "var(--win-ink)", borderRadius: 8, padding: "14px 16px" }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{t("allDone")}</div>
            <div style={{ fontSize: 14, marginTop: 2 }}>{t("allDoneText")}</div>
        </div>
    );
}

function Welcome() {
    const t = useTranslations();
    const rules = [
        { pts: 3, label: t("landing.scoring.exact") },
        { pts: 2, label: t("landing.scoring.goalDiff") },
        { pts: 1, label: t("landing.scoring.outcome") },
    ];
    return (
        <section style={{ background: "var(--brand-fill)", color: "var(--on-fill)", borderRadius: 8, padding: 20 }}>
            <h2 className="font-display" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>
                {t("dashboard.welcome.heading")}
            </h2>
            <ul className="grid grid-cols-3 gap-2" style={{ marginTop: 14 }}>
                {rules.map((r) => (
                    <li key={r.pts} style={{ background: "var(--on-fill-12)", borderRadius: 6, padding: "10px 12px" }}>
                        <div className="font-display" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>+{r.pts}</div>
                        <div style={{ fontSize: 13, lineHeight: 1.3, marginTop: 6 }}>{r.label}</div>
                    </li>
                ))}
            </ul>
            <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 14 }}>{t("dashboard.welcome.text")}</p>
        </section>
    );
}

function EmptyState({ message }: { message: string }) {
    return (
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
            {message}
        </div>
    );
}
