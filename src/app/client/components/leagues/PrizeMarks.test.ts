import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Candy, Cup } from "./PrizeMarks";

test("a cup has its name for screen readers and its place on it, so that the color is not the only difference", () => {
    for (const place of [1, 2, 3] as const) {
        const svg = renderToStaticMarkup(createElement(Cup, { place, label: `cup ${place}` }));
        expect(svg).toContain('role="img"');
        expect(svg).toContain(`aria-label="cup ${place}"`);
        expect(svg).toContain(`>${place}</text>`);
    }
});

test("the candy has its name for screen readers", () => {
    const svg = renderToStaticMarkup(createElement(Candy, { label: "candy" }));
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="candy"');
});
