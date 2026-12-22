import { describe, expect, test } from "bun:test";
import { timeUntil } from "./timeUntil";

const now = Date.parse("2026-12-22T12:00:00Z");
const at = (iso: string, locale: string) => timeUntil(iso, locale, now);

describe("timeUntil", () => {
    test("picks the largest whole unit and rounds down", () => {
        expect(at("2026-12-22T14:59:00Z", "en")).toBe("in 2 hours");
        expect(at("2026-12-24T11:59:00Z", "en")).toBe("in 1 day");
        expect(at("2026-12-22T12:45:30Z", "en")).toBe("in 45 minutes");
    });

    test("speaks Russian", () => {
        expect(at("2026-12-22T14:00:00Z", "ru")).toBe("через 2 часа");
    });

    test("never goes below a minute", () => {
        expect(at("2026-12-22T11:00:00Z", "en")).toBe("in 1 minute");
    });
});
