import { expect, test } from "bun:test";
import { contrast, type Look, lookColors, SCHEMES } from "./look";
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
