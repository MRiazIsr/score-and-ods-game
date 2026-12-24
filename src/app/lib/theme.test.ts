import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const css = readFileSync(join(import.meta.dir, "../globals.css"), "utf8");
const block = (selector: string): Record<string, string> => {
    const body = css.split(`${selector} {`)[1].split("\n}")[0];
    return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
};
const light = block(":root");
const dark = { ...light, ...block(':root[data-theme="dark"]') };

const luminance = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
};

/** Text and what it is written on. */
const TEXT: [string, string[]][] = [
    ["--ink", ["--paper", "--card", "--brand-soft"]],
    ["--ink2", ["--paper", "--card", "--line", "--line-soft"]],
    ["--brand", ["--paper", "--card", "--brand-soft"]],
    ["--brand-ink", ["--paper", "--card"]],
    ["--headline-red", ["--paper"]],
    ["--on-fill", ["--brand-fill", "--red-fill", "--dark-fill", "--busy-fill", "--logo-fill", "--logo-football"]],
    ["--plate-ink", ["--plate", "--plate-raised"]],
    ["--chip-ink", ["--line-soft"]],
    ["--live-ink", ["--live-soft", "--live-wash"]],
    ["--win-ink", ["--win-soft", "--card"]],
    ["--loss-ink", ["--loss-soft", "--error-wash", "--card"]],
    ["--success", ["--card", "--paper"]],
];

/** The league palettes are laid over the theme. */
const LEAGUES = ["PL", "CL", "NHL"];
const themes: [string, Record<string, string>][] = [
    ["light", light],
    ["dark", dark],
    ...LEAGUES.flatMap((code): [string, Record<string, string>][] => {
        const own = block(`:root:has([data-league="${code}"])`);
        const ownDark = block(`:root[data-theme="dark"]:has([data-league="${code}"])`);
        return [[`${code} light`, { ...light, ...own }], [`${code} dark`, { ...dark, ...own, ...ownDark }]];
    }),
];

test("the dark palette of a league sets every color of its light one", () => {
    for (const code of LEAGUES) {
        const colors = Object.keys(block(`:root:has([data-league="${code}"])`)).filter((k) => !k.startsWith("--r-"));
        expect(Object.keys(block(`:root[data-theme="dark"]:has([data-league="${code}"])`))).toEqual(expect.arrayContaining(colors));
    }
});

for (const [name, tokens] of themes) {
    test(`text can be read in the ${name} theme`, () => {
        const weak = TEXT.flatMap(([fg, backgrounds]) =>
            backgrounds
                .map((bg) => ({ fg, bg, ratio: contrast(tokens[fg], tokens[bg]) }))
                .filter(({ ratio }) => ratio < 4.5),
        );
        expect(weak).toEqual([]);
        expect(contrast(tokens["--field-line"], tokens["--card"])).toBeGreaterThanOrEqual(3);
    });
}
