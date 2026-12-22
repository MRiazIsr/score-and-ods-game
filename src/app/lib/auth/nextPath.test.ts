import { expect, test } from "bun:test";
import { safeNextPath, withNext } from "./nextPath";

test("a page of this site is kept with its query", () => {
    expect(safeNextPath("/match/5?a=1")).toBe("/match/5?a=1");
});

const refused = [
    null, undefined, "", "match/5", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com",
    "/.//evil.com", "/x/..//evil.com", "javascript:alert(1)", "http://", "/" + "a".repeat(600),
];
for (const next of refused) {
    test(`${JSON.stringify(next)?.slice(0, 30)} leads to the dashboard`, () => {
        expect(safeNextPath(next)).toBe("/dashboard");
    });
}

test("an accepted path stays on this site when a browser resolves it again", () => {
    for (const next of ["/a//b", "/%2F/evil.com", "/match/5#//evil.com", "/?next=//evil.com"]) {
        expect(new URL(safeNextPath(next), "https://pickthescore.app").host).toBe("pickthescore.app");
    }
});

test("the default target is not written into links", () => {
    expect(withNext("/login", "/match/5?a=1")).toBe("/login?next=%2Fmatch%2F5%3Fa%3D1");
    expect(withNext("/login", "/dashboard")).toBe("/login");
});
