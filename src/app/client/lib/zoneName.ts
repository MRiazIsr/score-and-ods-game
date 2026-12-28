import { utcOffset, zoneLabel } from "@/app/server/modules/telegram/schedule";

/** "Москва", "Moscow". "en-001": other English locales give many zones one abbreviation, such as ET. */
export function zoneName(timeZone: string, locale: string): string {
    const name = zoneLabel(timeZone, locale === "ru" ? "ru" : "en-001").replace(/ Time$/, "");
    // Zones without summer time in West Africa are all "GMT": the city tells them apart.
    return name.startsWith("GMT") ? timeZone.split("/").pop()!.replace(/_/g, " ") : name;
}

/** "Москва (UTC+3)" */
export const withOffset = (name: string, timeZone: string, at: Date) => `${name} (${utcOffset(timeZone, at)})`;

const cache = new Map<string, Record<string, string>>();

/** Names of all zones by id, made on the server: Chrome has no Russian names for most cities, not even for Moscow. */
export function zoneNames(locale: string): Record<string, string> {
    if (!cache.has(locale)) {
        cache.set(locale, Object.fromEntries(Intl.supportedValuesOf("timeZone").map((id) => [id, zoneName(id, locale)])));
    }
    return cache.get(locale)!;
}
