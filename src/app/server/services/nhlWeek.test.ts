import { expect, test } from "bun:test";
import { mondayOf, nhlToday, nhlWeek, pickWeek } from "./nhlWeek";

const START = "2026-09-29"; // a Tuesday

test.each([
    ["2026-09-29", 1],
    ["2026-10-04", 1],
    ["2026-10-05", 2],
    ["2026-12-26", 13],
    ["2026-12-31", 14],
    ["2027-01-01", 14],
])("%s is in week %i", (date, week) => {
    expect(nhlWeek(date, START)).toBe(week);
});

test("a week starts on Monday", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
});

test("the day changes at midnight in New York", () => {
    expect(nhlToday(new Date("2026-12-28T04:59:00Z"))).toBe("2026-12-27");
    expect(nhlToday(new Date("2026-12-28T05:00:00Z"))).toBe("2026-12-28");
});

const weeks = [
    { week: 13, start: "2026-12-21" },
    { week: 14, start: "2026-12-28" },
    { week: 16, start: "2027-01-11" },
];

test("opens on the current week, the next one in a break, the last one after the season", () => {
    expect(pickWeek(weeks, "2026-12-27")?.week).toBe(13);
    expect(pickWeek(weeks, "2027-01-05")?.week).toBe(16);
    expect(pickWeek(weeks, "2027-07-01")?.week).toBe(16);
    expect(pickWeek([], "2027-07-01")).toBeNull();
});

test("a week from the address is used only when it exists", () => {
    expect(pickWeek(weeks, "2026-12-27", "14")?.week).toBe(14);
    for (const asked of ["abc", "999", "", "-1"]) expect(pickWeek(weeks, "2026-12-27", asked)?.week).toBe(13);
});
