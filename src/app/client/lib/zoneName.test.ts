import { expect, test } from "bun:test";
import { withOffset, zoneName, zoneNames } from "./zoneName";

test.each([
    ["Europe/Moscow", "Москва", "Moscow"], ["Asia/Jerusalem", "Израиль", "Israel"], ["America/New_York", "Нью-Йорк", "New York"],
    ["America/Detroit", "Детройт", "Detroit"], ["Europe/Berlin", "Германия", "Germany"], ["UTC", "UTC", "UTC"],
])("%s has a name of its own in both languages", (zone, ru, en) => {
    expect([zoneName(zone, "ru"), zoneName(zone, "en")]).toEqual([ru, en]);
});

test("West African zones do not share the name GMT", () => {
    expect(zoneName("Africa/Sao_Tome", "en")).toBe("Sao Tome");
});

test("the offset is the one at the moment", () => {
    expect(withOffset("Israel", "Asia/Jerusalem", new Date("2026-12-24T12:00:00Z"))).toBe("Israel (UTC+2)");
    expect(withOffset("Israel", "Asia/Jerusalem", new Date("2026-07-24T12:00:00Z"))).toBe("Israel (UTC+3)");
});

test("all names are there, and no two zones share one", () => {
    for (const locale of ["ru", "en"]) {
        const names = Object.values(zoneNames(locale));
        expect(names.length).toBeGreaterThan(400);
        expect(new Set(names).size).toBe(names.length);
    }
    expect(zoneNames("ru")["Europe/Moscow"]).toBe("Москва");
});
