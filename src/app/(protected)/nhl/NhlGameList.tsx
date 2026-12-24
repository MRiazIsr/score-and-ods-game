"use client";

import { useLocale, useTranslations } from "next-intl";
import { NhlGameCard } from "@/app/client/components/stadium/NhlGameCard";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { useHydrated } from "@/app/client/lib/useHydrated";
import type { NhlGameView } from "@/app/server/services/nhlGames";

/** Games by day in the player's time zone, which the server does not know: until hydration the days are UTC and hidden. */
export function NhlGameList({ games }: { games: NhlGameView[] }) {
    const t = useTranslations("nhl");
    const hydrated = useHydrated();
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const timeZone = hydrated ? undefined : "UTC";
    const day = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "long", timeZone });
    const time = new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", timeZone });

    const byDay = (list: NhlGameView[]) => {
        const days = new Map<string, NhlGameView[]>();
        for (const game of list) {
            const key = day.format(new Date(game.startsAt));
            days.set(key, [...(days.get(key) ?? []), game]);
        }
        return [...days].map(([title, dayGames]) => (
            <section key={title}>
                <SectionHead title={title} />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {dayGames.map((game) => (
                        <NhlGameCard key={game.id} game={game} time={time.format(new Date(game.startsAt))} />
                    ))}
                </div>
            </section>
        ));
    };

    const isOver = (g: NhlGameView) => g.status === "FINISHED" || g.status === "CANCELED";
    const ahead = games.filter((g) => !isOver(g));
    const over = games.filter(isOver);

    return (
        <div style={{ display: "grid", gap: 24, visibility: hydrated ? undefined : "hidden" }}>
            {/* A week has about 50 games: the played ones must not push the open ones out of sight. */}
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
