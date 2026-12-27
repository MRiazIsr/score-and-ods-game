/** Pictures of a private league, in pixels. */
export const PICTURE_SIZES = {
    avatar: { width: 256, height: 256 },
    banner: { width: 1600, height: 400 },
    background: { width: 1080, height: 1920 }, // of the mini app: upright, like a phone
    promo: { width: 1200, height: 400 }, // at most: an advertisement is never cut
    prize: { width: 800, height: 800 }, // at most, too
} as const;

export type PictureKind = keyof typeof PICTURE_SIZES;

export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const isPictureKind = (kind: string): kind is PictureKind => Object.hasOwn(PICTURE_SIZES, kind);

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const KEY = new RegExp(`^(?:(${UUID})_)?${UUID}\\.webp$`);
/** Whether we make such names. */
export const isPictureKey = (key: string): boolean => KEY.test(key);
/** The name of a prize's picture begins with its league: the form sends it back, and nobody may name a file of others. */
export const isPrizePicture = (key: string, leagueId: string): boolean => KEY.exec(key)?.[1] === leagueId;

export const pictureUrl = (key: string | null): string | null => key && `/league-image/${key}`;
