import { getLocale, getTranslations } from "next-intl/server";
import { ButtonLink } from "@/app/client/components/ui/Button";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import type { NhlWeek } from "@/app/server/modules/nhl/types";
import { toNhlGameView } from "@/app/server/services/nhlGames";
import { nhlToday, pickWeek } from "@/app/server/services/nhlWeek";
import { NhlGameList } from "./NhlGameList";

export const generateMetadata = pageTitle("nav.nhl");

/** "21–27 Dec" */
function weekDates(locale: string, start: string): string {
    const monday = new Date(start);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).formatRange(monday, sunday);
}

export default async function NhlPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
    const session = await requireUser();
    const [t, locale, asked, season] = await Promise.all([getTranslations("nhl"), getLocale(), searchParams, nhlRepository.currentSeason()]);
    const weeks = season === null ? [] : await nhlRepository.weeks(season);
    const current = pickWeek(weeks, nhlToday(), String(asked.week));
    if (season === null || !current) return <EmptyState text={t("noGames")} />;

    const games = await nhlRepository.findWeek(season, current.week, session.user.userId);
    const at = weeks.indexOf(current);
    const arrow = (week: NhlWeek | undefined, label: string, sign: string) =>
        week ? (
            <ButtonLink href={`/nhl?week=${week.week}`} variant="outline" size="sm" aria-label={label}>
                <span aria-hidden>{sign}</span>
            </ButtonLink>
        ) : (
            <span />
        );

    return (
        <section style={{ display: "grid", gap: 20 }}>
            <div className="grid items-center gap-3" style={{ gridTemplateColumns: "48px 1fr 48px" }}>
                {arrow(weeks[at - 1], t("previousWeek"), "←")}
                <h2 className="text-center font-display" style={{ fontSize: 18, fontWeight: 700, letterSpacing: -0.3 }}>
                    {t("week", { week: current.week, dates: weekDates(locale, current.start) })}
                </h2>
                {arrow(weeks[at + 1], t("nextWeek"), "→")}
            </div>
            <NhlGameList key={current.week} games={games.map((g) => toNhlGameView(g))} />
        </section>
    );
}
