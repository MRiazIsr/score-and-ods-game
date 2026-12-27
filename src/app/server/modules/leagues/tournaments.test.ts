import { expect, test } from "bun:test";
import { sportOf, tournamentCodes } from "./tournaments";

test("keeps known tournaments once and in a fixed order", () => {
    expect(tournamentCodes(["NHL", "PL", "NHL"])).toEqual(["PL", "NHL"]);
    expect(tournamentCodes(["CL"])).toEqual(["CL"]);
});

test("drops everything else", () => {
    expect(tournamentCodes([])).toEqual([]);
    expect(tournamentCodes(["", "pl", "BL1", "toString", "__proto__", 2021, null])).toEqual([]);
});

test("a page has a sport only when all its tournaments share it", () => {
    expect(sportOf(["NHL"])).toBe("hockey");
    expect(sportOf(["PL", "CL"])).toBe("football");
    expect(sportOf(["PL", "NHL"])).toBeUndefined();
    expect(sportOf([])).toBeUndefined();
});
