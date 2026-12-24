const MIN = 2;
export const LEAGUE_NAME_MAX = 40;

/** Control characters, halves of broken pairs and marks that change the text direction around the name. */
export const UNSAFE = /[\p{Cc}\p{Cs}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

/** The name as it will be stored, or null when it is too short, too long or has no letter, digit or emoji. */
export function cleanLeagueName(raw: string): string | null {
    const name = raw.replace(/\s+/g, " ").replace(UNSAFE, "").trim();
    if (name.length < MIN || name.length > LEAGUE_NAME_MAX) return null;
    return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(name) ? name : null;
}
