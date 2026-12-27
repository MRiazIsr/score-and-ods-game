import { expect, test } from "bun:test";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import telegram from "../../../messages/telegram.ru.json";

const flat = (texts: object, path = ""): [string, string][] =>
    Object.entries(texts).flatMap(([key, value]) => (typeof value === "string" ? [[path + key, value]] : flat(value, `${path}${key}.`)));

/** Buttons of Telegram itself. */
const TELEGRAM = ["Начать", "Start"];

test("the guide has the same parts in both languages", () => {
    expect(flat(en.guide).map(([key]) => key)).toEqual(flat(ru.guide).map(([key]) => key));
});

test("every button and page that the guide names is called so on the site", () => {
    for (const { guide, ...site } of [ru, en]) {
        const names = new Set([...flat(site), ...flat(telegram.bot)].map(([, text]) => text).concat(TELEGRAM));
        const quoted = flat(guide).flatMap(([, text]) => [...text.matchAll(/[«“](.+?)[»”]/g)].map(([, name]) => name));
        expect(quoted.length).toBeGreaterThan(10);
        expect(quoted.filter((name) => !names.has(name))).toEqual([]);
    }
});
