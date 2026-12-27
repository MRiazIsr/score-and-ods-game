import { expect, test } from "bun:test";
import { NextIntlClientProvider } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import messages from "../../../../../messages/ru.json";
import { PickResult } from "./CardParts";

const banner = (points: number) =>
    renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "ru", messages, timeZone: "UTC" }, createElement(PickResult, { pick: { home: 2, away: 1 }, points })));

test("a pick with points is green and says how many", () => {
    const html = banner(3);
    expect(html).toContain("Ваш прогноз: 2–1");
    expect(html).toContain("+3 очка");
    expect(html).toContain("--win-soft");
});

test("a pick without points is red and says so", () => {
    const html = banner(0);
    expect(html).toContain("Ваш прогноз: 2–1");
    expect(html).toContain("Нет очков");
    expect(html).toContain("--loss-soft");
});
