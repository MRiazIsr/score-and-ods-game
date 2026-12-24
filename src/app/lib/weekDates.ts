/** "21–27 Dec" for the week that starts on this Monday, "YYYY-MM-DD". Null for a week without games. For the server: browsers may write the range differently. */
export function weekDates(locale: string, start: string): string;
export function weekDates(locale: string, start: string | null): string | null;
export function weekDates(locale: string, start: string | null): string | null {
    if (!start) return null;
    const monday = new Date(start);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).formatRange(monday, sunday);
}
