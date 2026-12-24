import { expect, test } from "bun:test";
import { currentSlot, isTimeZone, localDay, nextDay, resultsDueAt, slotOf, utcOffset, zonedInstant, zoneLabel } from "./channelSchedule";

const MSK = { timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
const at = (s: string) => new Date(s);

test("a slot lasts from one post to the next", () => {
    expect(currentSlot(at("2026-12-26T09:00:00Z"), MSK)).toEqual({ day: "2026-12-26", from: at("2026-12-26T09:00:00Z"), to: at("2026-12-27T09:00:00Z") });
    expect(currentSlot(at("2026-12-26T08:59:59Z"), MSK).day).toBe("2026-12-25");
});

test("other zones", () => {
    expect(zonedInstant("2026-12-27", "08:00", "Asia/Vladivostok")).toEqual(at("2026-12-26T22:00:00Z"));
    expect(zonedInstant("2027-01-01", "00:00", "America/New_York")).toEqual(at("2027-01-01T05:00:00Z"));
    expect(localDay(at("2026-12-26T22:00:00Z"), "Asia/Vladivostok")).toBe("2026-12-27");
});

test("summer time in New York", () => {
    const NY = { timeZone: "America/New_York", gamesTime: "12:00", resultsTime: "09:00" };
    expect(slotOf("2027-03-13", NY)).toEqual({ day: "2027-03-13", from: at("2027-03-13T17:00:00Z"), to: at("2027-03-14T16:00:00Z") });
    expect(zonedInstant("2027-03-14", "02:30", NY.timeZone)).toEqual(at("2027-03-14T07:30:00Z"));
    expect(zonedInstant("2026-11-01", "01:30", NY.timeZone)).toEqual(at("2026-11-01T05:30:00Z"));
});

test("calendar days", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2027-03-01", -1)).toBe("2027-02-28");
});

test("for 400 days a slot is the current one from its first to its last moment", () => {
    for (const timeZone of ["Europe/Moscow", "Asia/Vladivostok", "America/New_York"]) {
        for (const gamesTime of ["12:00", "02:30"]) {
            const t = { timeZone, gamesTime, resultsTime: "09:00" };
            for (let i = 0, day = "2026-12-01"; i < 400; i++, day = nextDay(day)) {
                const slot = slotOf(day, t);
                expect(currentSlot(slot.from, t).day).toBe(day);
                expect(currentSlot(new Date(slot.to.getTime() - 1), t).day).toBe(day);
            }
        }
    }
});

test.each([
    ["03:00", "2026-12-27T06:00:00Z"],
    ["04:00", "2026-12-27T06:00:00Z"],
    ["04:01", "2026-12-28T06:00:00Z"],
])("last game at %s UTC", (t, due) => expect(resultsDueAt(at(`2026-12-27T${t}:00Z`), MSK)).toEqual(at(due)));

test("labels", () => {
    const now = at("2026-12-26T00:00:00Z");
    expect(zoneLabel("Europe/Moscow", "ru")).toBe("Москва");
    expect(utcOffset("Europe/Moscow", now)).toBe("UTC+3");
    expect(utcOffset("UTC", now)).toBe("UTC");
    expect(utcOffset("Asia/Kolkata", now)).toBe("UTC+5:30");
    expect(utcOffset("America/New_York", now)).toBe("UTC-5");
    expect(isTimeZone("Europe/Moscow")).toBe(true);
    expect(isTimeZone("Mars/Base")).toBe(false);
    expect(isTimeZone("")).toBe(false);
});
