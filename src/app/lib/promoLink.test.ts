import { expect, test } from "bun:test";
import { readPromoLink } from "./promoLink";

test("takes a web address, with or without https://", () => {
    expect(readPromoLink(" shop.example.com/sale?x=1 ")).toBe("https://shop.example.com/sale?x=1");
    expect(readPromoLink("https://t.me/hockey_shop")).toBe("https://t.me/hockey_shop");
});

test("refuses everything else", () => {
    const bad = ["", "shop", "javascript:alert(1)", "data:text/html,x", "http://example.com", "tg://resolve?domain=x", "https://bank.com@evil.com/", `https://example.com/${"a".repeat(500)}`];
    expect(bad.map(readPromoLink)).toEqual(bad.map(() => null));
});
