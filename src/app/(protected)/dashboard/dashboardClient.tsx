"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Match } from "@/app/server/modules/competitions/types";
import type { DashboardFeed, UserStats } from "@/app/server/services/auth/DashboardService";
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
            <h1 className="sr-only">{t("nav.dashboard")}</h1>
            {/* One grid for the whole page. The last row takes the spare height, so a tall
                sidebar never opens a gap under the next pick. */}
            <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-start gap-x-6 gap-y-7 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr]">
                {showNextPick && (
                    <section className="lg:col-start-1 lg:row-start-1">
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

                <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:grid lg:gap-7">
                    {/* A newcomer on a phone reads the rules first. */}
                    <div className={isNewcomer ? "max-lg:-order-1" : ""}>
                        {isNewcomer ? <Welcome /> : <StatsPanel stats={stats} />}
                    </div>
                    <LeaguesSidebar leagues={friendLeagues} />
                </div>

                <div className={`grid gap-7 lg:col-start-1 ${showNextPick ? "lg:row-start-2" : "lg:row-span-2 lg:row-start-1"}`}>
                    {live.length > 0 && (
                        <MatchList
                            title={t("dashboard.liveNow")}
                            chip={t("dashboard.liveCount", { count: live.length })}
                            matches={live}
                            formFor={formFor}
                        />
                    )}
                    {listed.length > 0 && (
                        <MatchList
                            title={t("dashboard.upcoming")}
                            chip={t("dashboard.upcomingCount", { count: listed.length })}
                            matches={listed}
                            formFor={formFor}
                        />
                    )}
                    {upcoming.length === 0 && (
                        <section>
                            <SectionHead title={t("dashboard.upcoming")} chip={t("dashboard.nothingScheduled")} />
                            <EmptyState message={t("dashboard.emptyUpcoming")} />
                        </section>
                    )}
                    {settled.length > 0 && (
                        <MatchList
                            title={t("dashboard.recentlySettled")}
                            chip={t("dashboard.settledCount", { count: settled.length })}
                            matches={settled}
                            formFor={formFor}
                        />
                    )}
                </div>
            </div>
        </div>
    );
}

function MatchList({
    title,
    chip,
    matches,
    formFor,
}: {
    title: string;
    chip: string;
    matches: Match[];
    formFor: (teamId: number) => DashboardFeed["formByTeam"][number];
}) {
    return (
        <section>
            <SectionHead title={title} chip={chip} />
            <div className="grid" style={{ gap: 10 }}>
                {matches.map((m) => (
                    <MatchCardCompact key={m.id} match={m} homeForm={formFor(m.homeTeam.id)} awayForm={formFor(m.awayTeam.id)} />
                ))}
            </div>
        </section>
    );
}

/** All the numbers in one card: the total on top, the rest as rows of the same height. */
function StatsPanel({ stats }: { stats: UserStats }) {
    const t = useTranslations("stats");
    const rows = [
        { label: t("weekly"), value: `+${stats.weekly}` },
        { label: t("streak"), value: `${stats.streak}${stats.streak > 0 ? " 🔥" : ""}` },
        { label: t("hitRate"), value: `${stats.hitRate}%` },
    ];
    return (
        <section>
            <SectionHead title={t("heading")} />
            <dl style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden" }}>
                <div
                    className="flex items-center justify-between gap-3"
                    style={{ background: "var(--brand-fill)", color: "var(--on-fill)", padding: "14px 16px" }}
                >
                    <dt style={{ fontSize: 14, fontWeight: 600 }}>{t("totalPoints")}</dt>
                    <dd className="font-display" style={{ fontSize: 32, fontWeight: 700, lineHeight: 1, letterSpacing: -0.8 }}>
                        {stats.total}
                    </dd>
                </div>
                {rows.map((r, i) => (
                    <div
                        key={r.label}
                        className="flex items-center justify-between gap-3"
                        style={{ minHeight: 44, padding: "8px 16px", borderTop: i ? "1px solid var(--line-soft)" : "none" }}
                    >
                        <dt className="text-ink2" style={{ fontSize: 14 }}>{r.label}</dt>
                        <dd className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{r.value}</dd>
                    </div>
                ))}
            </dl>
        </section>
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
                note={
                    // the server can't know "now" for the viewer: the text appears after hydration
                    <LocalTime format={(tz) => (tz ? "–" : t("closes", { time: timeUntil(match.utcDate, locale) }))} />
                }
            />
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
        <section>
            <SectionHead title={t("nav.landing.scoring")} />
            <div style={{ background: "var(--brand-fill)", color: "var(--on-fill)", borderRadius: 10, padding: 16 }}>
            <p className="font-display" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2 }}>
                {t("dashboard.welcome.heading")}
            </p>
            <ul className="grid grid-cols-3 gap-2" style={{ marginTop: 14 }}>
                {rules.map((r) => (
                    <li key={r.pts} style={{ background: "var(--on-fill-12)", borderRadius: 6, padding: "10px 8px" }}>
                        <div className="font-display" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>+{r.pts}</div>
                        <div style={{ fontSize: 13, lineHeight: 1.3, marginTop: 6 }}>{r.label}</div>
                    </li>
                ))}
            </ul>
            <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 14 }}>{t("dashboard.welcome.text")}</p>
            </div>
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
