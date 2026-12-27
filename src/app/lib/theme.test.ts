import { expect, test } from "bun:test";
import { contrast } from "./look";
import { block, dark, light, weakText } from "./themeRules";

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
        expect(weakText(tokens)).toEqual([]);
        expect(contrast(tokens["--field-line"], tokens["--card"])).toBeGreaterThanOrEqual(3);
    });
}
