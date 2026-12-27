export const PROMO_LINK_MAX = 500;

/** The address an advertising banner leads to, or null when it is not one. "https://" may be left out. */
export function readPromoLink(raw: string): string | null {
    const typed = raw.trim();
    const url = URL.parse(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`);
    // A name before "@" would make a strange site look like a known one.
    const good = url?.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password && url.href.length <= PROMO_LINK_MAX;
    return good ? url.href : null;
}
