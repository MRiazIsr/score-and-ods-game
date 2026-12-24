import { expect, test } from "bun:test";
import { widgetTexts } from "./texts";

const flat = (texts: object, path = ""): [string, string][] =>
    Object.entries(texts).flatMap(([key, value]) => (typeof value === "string" ? [[path + key, value]] : flat(value, `${path}${key}.`)));
/** Of the mini app alone. */
const UNUSED = ["title", "outside", "subscribe", "promo", "games.consent"];

test("both languages have the same texts", () => {
    const keys = (lang: "ru" | "en") => flat(widgetTexts(lang).app).map(([key]) => key).filter((key) => !UNUSED.includes(key)).sort();
    expect(keys("ru")).toEqual(keys("en"));
    const prizes = new Set(flat(widgetTexts("en").prizes).map(([key]) => key));
    expect(flat(widgetTexts("ru").prizes).map(([key]) => key).filter((key) => !prizes.has(key))).toEqual([]);
});

test("a visitor of a website reads nothing about Telegram or a channel", () => {
    for (const lang of ["ru", "en"] as const) {
        const texts = flat(widgetTexts(lang).app).filter(([key]) => !UNUSED.includes(key));
        expect(texts.filter(([, text]) => /telegram|канал|channel/i.test(text))).toEqual([]);
    }
});
