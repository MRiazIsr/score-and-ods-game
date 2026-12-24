import { expect, test } from "bun:test";
import { frameAncestors, readSites } from "./widgetSites";

test("an owner may paste any address", () => {
    expect(readSites("https://www.Site.com/news?x=1\n blog.site.com, site.com\nhttp://спорт.рф/")).toEqual(["site.com", "blog.site.com", "xn--n1alr1a.xn--p1ai"].map((s, i) => i === 2 ? new URL("https://спорт.рф").hostname : s));
    expect(readSites(" \n")).toEqual([]);
});

test.each(["localhost", "1.2.3.4", "site.com:8080", "site.com;script-src", "javascript:alert(1)", "https://*.com", "a b", "site", "ftp://site.com", "https://user@site.com"])("%s is no website", (raw) => {
    expect(readSites(raw)).toBe("site");
});

test("five at most", () => {
    const sites = ["a.com", "b.com", "c.com", "d.com", "e.com"];
    expect(readSites(sites.join(" "))).toEqual(sites);
    expect(readSites([...sites, "www.a.com"].join("\n"))).toEqual(sites);
    expect(readSites([...sites, "f.com"].join("\n"))).toBe("tooManySites");
});

test("only the named websites may frame the widget", () => {
    expect(frameAncestors(["a.com", "b.org"])).toBe("frame-ancestors https://a.com https://www.a.com https://b.org https://www.b.org");
    expect(frameAncestors([])).toBe("frame-ancestors 'none'");
});
