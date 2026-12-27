"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { feedKey, type FeedItem, type FeedTeam } from "@/app/server/modules/feed/types";
import type { UserStats } from "@/app/server/services/auth/DashboardService";
import type { HomeFeed } from "@/app/server/services/homeFeed";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import { isPredictionOpen } from "@/app/client/lib/isPredictionOpen";
import { timeUntil } from "@/app/client/lib/timeUntil";
import { MatchCardCompact, useFormatKickoff } from "@/app/client/components/stadium/MatchCardCompact";
import { NhlGameCard } from "@/app/client/components/stadium/NhlGameCard";
import { LeaguesSidebar, type FriendLeague } from "@/app/client/components/stadium/LeaguesSidebar";
import { Button } from "@/app/client/components/ui/Button";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { FeedSettings } from "./FeedSettings";

interface FeedProps {
    feed: HomeFeed;
    stats: UserStats;
    friendLeagues: FriendLeague[];
}

/** Can still be predicted, and is not yet. */
function needsPick(item: FeedItem): boolean {
    if (item.sport === "hockey") return item.game.open && !item.game.pick;
    return isPredictionOpen(item.match) && !item.match.predictedScore?.isPredicted;
}

export default function DashboardClient({ teams, ...rest }: FeedProps & { teams: FeedTeam[] }) {
    const t = useTranslations("nav");
    const { prefs } = rest.feed;
    return (
        <div style={{ background: "var(--paper)", minHeight: "calc(100vh - 56px)", paddingBottom: 48 }}>
            <h1 className="sr-only">{t("dashboard")}</h1>
            <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-6">
                <FeedSettings saved={prefs} teams={teams} />
                {/* Another choice is another queue of picks. */}
                <Feed key={JSON.stringify(prefs)} {...rest} />
            </div>
        </div>
    );
}

function Feed({ feed, stats, friendLeagues }: FeedProps) {
    const t = useTranslations();
    const { live, upcoming, settled } = feed;

    // The queue is fixed on arrival, so the match just predicted stays in place (with its
    // confirmation) until the player moves on, although the refreshed feed drops it from the open ones.
    const [queue] = useState(() => upcoming.filter(needsPick));
    const [savedKeys, setSavedKeys] = useState<string[]>([]);
    const [currentKey, setCurrentKey] = useState(() => queue[0] && feedKey(queue[0]));
    const onSaved = useCallback((key: string) => setSavedKeys((keys) => (keys.includes(key) ? keys : [...keys, key])), []);
    const current = queue.find((m) => feedKey(m) === currentKey);
    const left = queue.filter((m) => !savedKeys.includes(feedKey(m)));
    const isNewcomer = stats.settledPicks === 0;
    const showNextPick = upcoming.length > 0;
    const listed = upcoming.filter((m) => feedKey(m) !== currentKey);

    return (
        // One grid for the whole page. The last row takes the spare height, so a tall
        // sidebar never opens a gap under the next pick.
        <div className="grid grid-cols-1 items-start gap-x-6 gap-y-7 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr]">
            {showNextPick && (
                <section className="lg:col-start-1 lg:row-start-1">
                    <SectionHead
                        title={t("dashboard.nextPick.heading")}
                        chip={left.length ? t("dashboard.nextPick.left", { count: left.length }) : undefined}
                    />
                    {current ? (
                        <NextPick
                            item={current}
                            feed={feed}
                            saved={savedKeys.includes(feedKey(current))}
                            onSaved={onSaved}
                            onNext={left.length ? () => setCurrentKey(feedKey(left[0])) : undefined}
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
                        items={live}
                        feed={feed}
                    />
                )}
                {listed.length > 0 && (
                    <MatchList
                        title={t("dashboard.upcoming")}
                        chip={t("dashboard.upcomingCount", { count: listed.length })}
                        items={listed}
                        feed={feed}
                    />
                )}
                {upcoming.length === 0 && (
                    <section>
                        <SectionHead title={t("dashboard.upcoming")} chip={t("dashboard.nothingScheduled")} />
                        <EmptyState text={t("dashboard.emptyUpcoming")} />
                    </section>
                )}
                {settled.length > 0 && (
                    <MatchList
                        title={t("dashboard.recentlySettled")}
                        chip={t("dashboard.settledCount", { count: settled.length })}
                        items={settled}
                        feed={feed}
                    />
                )}
            </div>
        </div>
    );
}

function MatchList({ title, chip, items, feed }: { title: string; chip: string; items: FeedItem[]; feed: HomeFeed }) {
    return (
        <section>
            <SectionHead title={title} chip={chip} />
            <div className="grid" style={{ gap: 10 }}>
                {items.map((item) => <FeedCard key={feedKey(item)} item={item} feed={feed} mode="view" />)}
            </div>
        </section>
    );
}

interface FeedCardProps {
    item: FeedItem;
    feed: HomeFeed;
    mode: "view" | "predict";
    /** Must be stable (useCallback). */
    onSaved?: (key: string) => void;
    note?: ReactNode;
}

/** The card of the sport. */
function FeedCard({ item, feed, mode, onSaved, note }: FeedCardProps) {
    const formatKickoff = useFormatKickoff();
    const key = feedKey(item);
    const saved = useCallback(() => onSaved?.(key), [onSaved, key]);
    const shared = { mode, note, onSaved: saved, favorites: feed.prefs.teams[item.sport] };
    if (item.sport === "hockey") {
        return <NhlGameCard home game={item.game} time={<LocalTime format={(tz) => formatKickoff(item.startsAt, tz)} />} {...shared} />;
    }
    const { match } = item;
    return <MatchCardCompact match={match} homeForm={feed.formByTeam[match.homeTeam.id] ?? []} awayForm={feed.formByTeam[match.awayTeam.id] ?? []} {...shared} />;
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
            <dl className="card overflow-hidden">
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

function NextPick({ item, feed, saved, onSaved, onNext }: {
    item: FeedItem;
    feed: HomeFeed;
    saved: boolean;
    onSaved: (key: string) => void;
    onNext?: () => void;
}) {
    const t = useTranslations("dashboard.nextPick");
    const locale = useLocale();
    const ref = useRef<HTMLDivElement>(null);
    return (
        <div ref={ref} tabIndex={-1} className="grid gap-2.5">
            <FeedCard
                key={feedKey(item)}
                item={item}
                feed={feed}
                mode="predict"
                onSaved={onSaved}
                note={
                    // the server can't know "now" for the viewer: the text appears after hydration
                    <LocalTime format={(tz) => (tz ? "–" : t("closes", { time: timeUntil(item.startsAt, locale) }))} />
                }
            />
            {saved && onNext && (
                <Button
                    variant="brand"
                    onClick={() => {
                        onNext();
                        ref.current?.focus(); // this button goes away
                    }}
                >
                    {t("next")}
                </Button>
            )}
            {saved && !onNext && <AllDone />}
        </div>
    );
}

function AllDone() {
    const t = useTranslations("dashboard.nextPick");
    return (
        <div style={{ background: "var(--win-soft)", color: "var(--win-ink)", borderRadius: "var(--r-lg)", padding: "14px 16px" }}>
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
            <div style={{ background: "var(--brand-fill)", color: "var(--on-fill)", borderRadius: "var(--r-lg)", padding: 16 }}>
            <p className="font-display" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2 }}>
                {t("dashboard.welcome.heading")}
            </p>
            <ul className="grid grid-cols-3 gap-2" style={{ marginTop: 14 }}>
                {rules.map((r) => (
                    <li key={r.pts} style={{ background: "var(--on-fill-12)", borderRadius: "var(--r-md)", padding: "10px 8px" }}>
                        <div className="font-display" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>+{r.pts}</div>
                        <div style={{ fontSize: 13, lineHeight: 1.3, marginTop: 6 }}>{r.label}</div>
                    </li>
                ))}
            </ul>
            <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 14 }}>{t("dashboard.welcome.text")}</p>
            <Link href="/how-it-works" className="inline-flex items-center underline" style={{ minHeight: 44, marginBottom: -10, fontSize: 14, fontWeight: 700 }}>
                {t("guide.title")}
            </Link>
            </div>
        </section>
    );
}
