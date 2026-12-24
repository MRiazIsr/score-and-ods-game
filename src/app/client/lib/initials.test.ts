import { expect, test } from "bun:test";
import { initials } from "./initials";

test.each([
    ["Friday Football", "FF"],
    ["@mark", "MA"],
    ["Пятничный футбол по выходным", "ПВ"],
    ["🏆 Friday", "🏆F"],
    ["🏒🏒", "🏒🏒"],
    ["  ", "??"],
])("%p → %p", (name, expected) => {
    expect(initials(name)).toBe(expected);
});
