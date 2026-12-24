/** Pictures of a private league, in pixels. */
export const PICTURE_SIZES = {
    avatar: { width: 256, height: 256 },
    banner: { width: 1600, height: 400 },
    background: { width: 1080, height: 1920 }, // of the mini app: upright, like a phone
    promo: { width: 1200, height: 400 }, // at most: an advertisement is never cut
} as const;

export type PictureKind = keyof typeof PICTURE_SIZES;

export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const isPictureKind = (kind: string): kind is PictureKind => Object.hasOwn(PICTURE_SIZES, kind);

export const pictureUrl = (key: string | null): string | null => key && `/league-image/${key}`;
