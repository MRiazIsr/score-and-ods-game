import { expect, test } from "bun:test";
import { weekDates } from "./weekDates";

test("a week from Monday to Sunday, also over the new year", () => {
    expect(weekDates("en", "2026-12-21").replace(/\s/g, " ")).toMatch(/^21\s?–\s?27 Dec$/);
    expect(weekDates("ru", "2026-12-28")).toContain("2027");
});

test("a week without games has no dates", () => {
    expect(weekDates("en", null)).toBeNull();
});
