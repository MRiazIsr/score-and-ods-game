/**
 * The colors of a channel's own look of the mini app: two picked colors, an optional third, the rest computed.
 * Pure: the server and the browser use it. Every color is "#rrggbb"; the input is not checked here.
 */
export interface Scheme { background: string; accent: string }

/** `button`: empty until the admin sets it, then the button is no longer the accent. */
export interface Look extends Scheme { button?: string | null }

/** Named in the messages of the settings by `id`. */
export const SCHEMES = [
    { id: "ice", background: "#e9f2f7", accent: "#0b5e85" },
    { id: "night", background: "#0b1d33", accent: "#e4002b" },
    { id: "red", background: "#a6001a", accent: "#ffffff" },
    { id: "forest", background: "#0f3d2e", accent: "#7bd88f" },
    { id: "gold", background: "#141414", accent: "#e0b13a" },
    { id: "graphite", background: "#2b2f33", accent: "#4da3ff" },
] as const;

const WHITE = "#ffffff";
const BLACK = "#000000";

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (channels: number[]): string => "#" + channels.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");

/** `share` of `over` laid on `base`. With black or white as `over` the hue stays. */
const mix = (base: string, over: string, share: number): string => {
    const top = rgb(over);
    return toHex(rgb(base).map((c, i) => c + (top[i] - c) * share));
};

const luminance = (hex: string): number => {
    const [r, g, b] = rgb(hex).map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a: string, b: string): number => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
};

/** White or black, whichever reads better: one of the two always reaches 4.5:1. */
const textOn = (fill: string): string => (contrast(fill, WHITE) >= contrast(fill, BLACK) ? WHITE : BLACK);

/**
 * `mode` is the theme of globals.css that `tokens` are laid over: text, results and feedback keep its colors.
 * `--backdrop` is the background itself; `--paper` is a surface that text may stand on.
 */
export function lookColors({ background, accent, button }: Look) {
    const mode: "light" | "dark" = luminance(background) > 0.18 ? "light" : "dark";
    const [surface, far] = mode === "light" ? [WHITE, BLACK] : ["#141414", WHITE];
    const card = mix(surface, background, mode === "light" ? 0.04 : 0.1);
    const paper = mix(surface, background, mode === "light" ? 0.08 : 0.16);
    const soft = mix(card, accent, 0.14);

    // the accent as text: moved towards black or white until it reads on every surface
    let brand = accent.toLowerCase();
    let steps = 0;
    while ([card, paper, soft].some((under) => contrast(brand, under) < 4.5)) brand = mix(accent, far, ++steps / 20);

    const fill = (button || accent).toLowerCase();
    const onFill = textOn(fill);
    return {
        mode,
        accentAdjusted: steps > 0,
        tokens: {
            "--backdrop": background.toLowerCase(),
            "--paper": paper,
            "--card": card,
            "--line": mix(card, far, 0.12),
            "--line-soft": mix(card, far, 0.06),
            "--brand": brand,
            "--brand-ink": brand,
            "--brand-soft": soft,
            // one text color serves every fill, so every fill gets the button color
            "--on-fill": onFill,
            "--brand-fill": fill,
            "--red-fill": fill,
            "--dark-fill": fill,
            "--logo-fill": fill,
            "--logo-football": fill,
            "--busy-fill": mix(fill, textOn(onFill), 0.3),
        } as Record<string, string>,
    };
}

/** A color is one whose channels differ at least this much; the rest is black, white or gray. */
const CHROMA = 48;
/** Less than this share of a picture is noise. */
const NOISE = 0.02;

const chroma = (channels: number[]) => Math.max(...channels) - Math.min(...channels);

/**
 * Up to three schemes from the pixels of a picture, as `getImageData().data` gives them:
 * a dark one, a light one and one with the strongest color as the background. Meant for a small copy.
 */
export function pictureSchemes(pixels: Uint8ClampedArray): Scheme[] {
    // close shades count as one color: 8 levels a channel
    const buckets = new Map<number, number[]>();
    let total = 0;
    for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b, alpha] = pixels.subarray(i, i + 4);
        if (alpha < 128) continue;
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const sum = buckets.get(key) ?? [0, 0, 0, 0];
        buckets.set(key, [sum[0] + 1, sum[1] + r, sum[2] + g, sum[3] + b]);
        total++;
    }
    if (!total) return [];

    const found = [...buckets.values()].map(([count, ...sums]) => ({ count, channels: sums.map((sum) => sum / count) }));
    const colorful = found
        .filter(({ channels }) => chroma(channels) >= CHROMA)
        .sort((a, b) => b.count * chroma(b.channels) - a.count * chroma(a.channels));

    if (colorful.reduce((sum, color) => sum + color.count, 0) < total * NOISE) {
        const level = found.reduce((sum, { count, channels: [r, g, b] }) => sum + count * (r + g + b) / 3, 0) / total;
        const gray = toHex([level, level, level]);
        return [
            { background: "#111111", accent: WHITE },
            { background: WHITE, accent: "#111111" },
            { background: gray, accent: textOn(gray) },
        ];
    }

    const [first] = colorful;
    const strong = toHex(first.channels);
    const second = colorful.find(({ count, channels }) =>
        count >= total * NOISE && Math.hypot(...channels.map((c, i) => c - first.channels[i])) > 96);
    return [
        { background: mix(strong, BLACK, 0.8), accent: strong },
        { background: mix(strong, WHITE, 0.9), accent: strong },
        { background: strong, accent: second ? toHex(second.channels) : textOn(strong) },
    ];
}
