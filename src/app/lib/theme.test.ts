import { expect, test } from "bun:test";
import { contrast } from "./look";
import { dark, light, weakText } from "./themeRules";

for (const [name, tokens] of [["light", light], ["dark", dark]] as const) {
    test(`text can be read in the ${name} theme`, () => {
        expect(weakText(tokens)).toEqual([]);
        expect(contrast(tokens["--field-line"], tokens["--card"])).toBeGreaterThanOrEqual(3);
    });
}
