"use client";

import { useLocale, useTranslations } from "next-intl";
import { MatchCard } from "@/app/client/components/stadium/MatchCard";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { useHydrated } from "@/app/client/lib/useHydrated";
import type { MatchView } from "@/app/server/services/matchView";

/** Matches by day in the player's time zone, which the server does not know: until hydration the days are UTC and hidden. */
export function MatchDays({ matches }: { matches: MatchView[] }) {
    const t = useTranslations("tournament");
    const hydrated = useHydrated();
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const timeZone = hydrated ? undefined : "UTC";
    const day = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "long", timeZone });
    const time = new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", timeZone });

    const byDay = (list: MatchView[]) => {
        const days = new Map<string, MatchView[]>();
        for (const match of list) {
            const key = day.format(new Date(match.startsAt));
            days.set(key, [...(days.get(key) ?? []), match]);
        }
        return [...days].map(([title, dayMatches]) => (
            <section key={title}>
                <SectionHead title={title} />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {dayMatches.map((match) => (
                        <MatchCard key={match.id} match={match} time={time.format(new Date(match.startsAt))} />
                    ))}
                </div>
            </section>
        ));
    };

    const isOver = (m: MatchView) => m.status === "FINISHED" || m.status === "CANCELED";
    const ahead = matches.filter((m) => !isOver(m));
    const over = matches.filter(isOver);

    return (
        <div style={{ display: "grid", gap: 24, visibility: hydrated ? undefined : "hidden" }}>
            {/* An NHL week has about 50 games: the played ones must not push the open ones out of sight. */}
            {ahead.length > 0 && over.length > 0 ? (
                <details className="card" style={{ padding: "0 14px" }}>
                    <summary className="cursor-pointer" style={{ padding: "12px 0", fontSize: 14, fontWeight: 600 }}>{t("played", { count: over.length })}</summary>
                    <div style={{ display: "grid", gap: 24, padding: "8px 0 14px" }}>{byDay(over)}</div>
                </details>
            ) : (
                byDay(over)
            )}
            {byDay(ahead)}
        </div>
    );
}
