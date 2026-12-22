const UNITS = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
] as const;

/** "in 2 hours" / "через 2 часа", rounded down so that it never promises more time than there is. */
export function timeUntil(iso: string, locale: string, now = Date.now()): string {
    const ms = Math.max(0, new Date(iso).getTime() - now);
    const [unit, size] = UNITS.find(([, size]) => ms >= size) ?? UNITS[UNITS.length - 1];
    return new Intl.RelativeTimeFormat(locale).format(Math.max(1, Math.floor(ms / size)), unit);
}
