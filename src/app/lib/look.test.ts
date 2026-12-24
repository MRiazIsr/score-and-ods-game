import { expect, test } from "bun:test";
import { contrast, type Look, lookColors, pictureSchemes, SCHEMES } from "./look";
import { dark, light, weakText } from "./themeRules";

const problems = (look: Look) => {
    const { mode, tokens } = lookColors(look);
    const all: Record<string, string> = { ...(mode === "dark" ? dark : light), ...tokens };
    const edge = contrast(all["--field-line"], all["--card"]);
    return [...weakText(all), ...(edge < 3 ? [{ fg: "--field-line", bg: "--card", ratio: edge }] : [])]
        .map((problem) => ({ ...look, ...problem }));
};

const LEVELS = ["00", "55", "aa", "ff"];
// every mix of the levels, and the grays where the surfaces turn from dark to light
const COLORS = [
    ...LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.map((b) => `#${r}${g}${b}`))),
    "#747474", "#767676", "#777777", "#808080",
];

test("there are six ready schemes, and each can be read", () => {
    expect(SCHEMES).toHaveLength(6);
    expect(SCHEMES.flatMap(problems)).toEqual([]);
});

test("any background, accent and button color give text that can be read", () => {
    const found = COLORS.flatMap((background) =>
        COLORS.flatMap((accent, i) => [
            ...problems({ background, accent }),
            ...problems({ background, accent, button: COLORS[(i + 23) % COLORS.length] }),
        ]),
    );
    expect(found.slice(0, 5)).toEqual([]);
});

test("the tokens are those of globals.css, and the background stays as picked", () => {
    const { tokens } = lookColors({ background: "#0B1D33", accent: "#E4002B" });
    expect(Object.keys(tokens).filter((name) => !(name in light))).toEqual(["--backdrop"]);
    expect(tokens["--backdrop"]).toBe("#0b1d33");
});

test("the lightness of the background picks light or dark surfaces", () => {
    expect(lookColors({ background: "#e9f2f7", accent: "#0b5e85" }).mode).toBe("light");
    expect(lookColors({ background: "#0b1d33", accent: "#e4002b" }).mode).toBe("dark");
});

test("only an unreadable accent is shifted", () => {
    const fine = lookColors({ background: "#ffffff", accent: "#0B5E85" });
    expect(fine.accentAdjusted).toBe(false);
    expect(fine.tokens["--brand"]).toBe("#0b5e85");
    const white = lookColors({ background: "#ffffff", accent: "#ffffff" });
    expect(white.accentAdjusted).toBe(true);
    expect(white.tokens["--brand"]).not.toBe("#ffffff");
});

test("the button is the accent until it has a color of its own", () => {
    const look = { background: "#0b1d33", accent: "#e4002b" };
    expect(lookColors(look).tokens["--red-fill"]).toBe("#e4002b");
    expect(lookColors({ ...look, button: "#FFD100" }).tokens["--red-fill"]).toBe("#ffd100");
    expect(lookColors({ ...look, button: "#FFD100" }).tokens["--on-fill"]).toBe("#000000");
});

/** RGBA pixels: so many of each color. */
const picture = (...parts: [string, number][]) =>
    new Uint8ClampedArray(parts.flatMap(([color, count]) =>
        Array.from({ length: count }, () => [...[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), 255]).flat()));
const isGray = (color: string) => color.slice(1, 3) === color.slice(3, 5) && color.slice(3, 5) === color.slice(5, 7);
const isBlue = (color: string) => color.slice(5, 7) > color.slice(1, 3);

test("an empty or transparent picture gives no schemes", () => {
    expect(pictureSchemes(new Uint8ClampedArray())).toEqual([]);
    expect(pictureSchemes(new Uint8ClampedArray(400))).toEqual([]);
});

test("a gray picture gives black, white and gray, whatever a few loud pixels say", () => {
    const schemes = pictureSchemes(picture(["#404040", 60], ["#c0c0c0", 39], ["#ff0000", 1]));
    expect(schemes).toHaveLength(3);
    expect(schemes.flatMap((s) => [s.background, s.accent]).filter((color) => !isGray(color))).toEqual([]);
});

test("a one-color picture gives a dark scheme, a light one and the color itself", () => {
    const [night, day, strong] = pictureSchemes(picture(["#c8102e", 100]));
    expect(lookColors(night).mode).toBe("dark");
    expect(lookColors(day).mode).toBe("light");
    expect([night.accent, day.accent, strong.background]).toEqual(["#c8102e", "#c8102e", "#c8102e"]);
    expect(strong.accent).toBe("#ffffff");
});

test("the second color of a colorful picture is the accent on the strongest one", () => {
    const schemes = pictureSchemes(picture(["#1044a0", 60], ["#f08000", 30], ["#ffffff", 10]));
    expect(schemes[2]).toEqual({ background: "#1044a0", accent: "#f08000" });
});

test("many shades of one color are still a color", () => {
    const shades = Array.from({ length: 100 }, (_, i): [string, number] => [`#20${(40 + i).toString(16).padStart(2, "0")}c0`, 1]);
    const schemes = pictureSchemes(picture(...shades, ["#808080", 100]));
    expect(isBlue(schemes[2].background)).toBe(true);
});

test("every offered scheme can be read", () => {
    const pictures = [
        picture(["#808080", 10]), picture(["#ffff00", 10]), picture(["#000080", 10]),
        picture(["#ff0000", 5], ["#00ff00", 4], ["#0000ff", 3]),
    ];
    expect(pictures.flatMap(pictureSchemes).flatMap(problems)).toEqual([]);
});
