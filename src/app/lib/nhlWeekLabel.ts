import { getLocale, getTranslations } from "next-intl/server";
import { weekDates } from "./weekDates";

/** Names a week by its number and Monday, "Week 13 · 21–27 Dec". A week whose games were all moved away has no Monday. */
export async function nhlWeekLabel(): Promise<(week: number, start: string | null) => string> {
    const [t, locale] = await Promise.all([getTranslations("nhl"), getLocale()]);
    return (week, start) => {
        const dates = weekDates(locale, start);
        return dates ? t("week", { week, dates }) : t("weekOnly", { week });
    };
}
