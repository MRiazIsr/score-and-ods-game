import { describe, expect, test } from "bun:test";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { forPrizes, leagueDay, periodCanClose, periodIsOver, placeRange, seasonIsOver, weekOf, winners, type Prize } from "./leaguePrizes";

/** Players "p1", "p2", … with these points, best first. */
const table = (...points: number[]) => points.map((p, i) => ({ name: `p${i + 1}`, points: p }));
const won = (points: number[], prizes: Prize[]) =>
    winners(table(...points), prizes).map((w) => [w.place, w.player.name, w.text, w.fromBottom]);

const PRIZES: Prize[] = [
    { fromBottom: 1, text: "candy" },
    { from: 2, to: 3, text: "stickers" },
    { from: 1, to: 1, text: "jersey" },
];

describe("winners", () => {
    test("nobody takes part", () => {
        expect(won([], PRIZES)).toEqual([]);
    });

    test("one player takes the first prize and no candy on top of it", () => {
        expect(won([5], PRIZES)).toEqual([[1, "p1", "jersey", false]]);
    });

    test("two players: both places are prizes from the top", () => {
        expect(won([5, 3], PRIZES)).toEqual([[1, "p1", "jersey", false], [2, "p2", "stickers", false]]);
    });

    test("a hundred players: a range of places, then the last one, who has no points", () => {
        const points = Array.from({ length: 100 }, (_, i) => 99 - i);
        expect(won(points, PRIZES)).toEqual([
            [1, "p1", "jersey", false],
            [2, "p2", "stickers", false],
            [3, "p3", "stickers", false],
            [100, "p100", "candy", true],
        ]);
    });

    test("a place from the top needs points", () => {
        expect(won([4, 0, 0, 0], PRIZES)).toEqual([[1, "p1", "jersey", false], [4, "p4", "candy", true]]);
    });

    test("no candy on a place that has a prize from the top, also when nobody got that prize", () => {
        expect(won([4, 0, 0], PRIZES)).toEqual([[1, "p1", "jersey", false]]);
    });

    test("the place from the bottom is counted from the end", () => {
        expect(won([9, 7, 5, 3], [{ fromBottom: 2, text: "candy" }])).toEqual([[3, "p3", "candy", true]]);
    });

    test("fewer players than the place from the bottom", () => {
        expect(won([9, 7], [{ fromBottom: 3, text: "candy" }])).toEqual([]);
    });
});

describe("placeRange", () => {
    const row = (points: number, exact = 0, difference = 0, outcome = 0) => ({ points, exact, difference, outcome });
    const rows = [row(9), row(9), row(7, 1), row(7, 0, 1), row(7, 0, 0, 1), row(3, 0, 1, 1), row(3, 0, 1, 1), row(3, 0, 1, 1)];
    const ranges = rows.map((_, i) => placeRange(rows, i));

    test("equal in everything that decides the order, also at both ends of the table", () => {
        expect(ranges).toEqual(["1–2", "1–2", "3", "4", "5", "6–8", "6–8", "6–8"]);
    });
});

const FOOTBALL: TournamentCode[] = ["PL"];
const NHL: TournamentCode[] = ["PL", "NHL"];
const at = (iso: string) => new Date(iso);

describe("a week and own dates", () => {
    test("the day is the NHL's own one when the league has the NHL, else UTC", () => {
        const night = at("2026-12-28T03:00:00Z"); // Sunday evening in New York
        expect([NHL, FOOTBALL, []].map((codes) => leagueDay(night, codes))).toEqual(["2026-12-27", "2026-12-28", "2026-12-28"]);
    });

    test("a week is Monday to Sunday, also over the new year", () => {
        expect(weekOf("2026-12-28")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
        expect(weekOf("2027-01-03")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    });

    test("over once the last day has passed", () => {
        expect(periodIsOver("2026-12-27", at("2026-12-27T23:59:59Z"), FOOTBALL)).toBe(false);
        expect(periodIsOver("2026-12-27", at("2026-12-28T00:00:00Z"), FOOTBALL)).toBe(true);
        expect(periodIsOver("2026-12-27", at("2026-12-28T04:59:59Z"), NHL)).toBe(false);
        expect(periodIsOver("2026-12-27", at("2026-12-28T05:00:00Z"), NHL)).toBe(true);
    });

    const monday = at("2026-12-28T12:00:00Z");
    const close = (status: "FINISHED" | "IN_PLAY" | "POSTPONED" | "CANCELED", scored: boolean, now = monday) =>
        periodCanClose("2026-12-27", [{ status, scored }], now, FOOTBALL);

    test("closed when it is over and the games have their points", () => {
        expect(close("FINISHED", true)).toBe(true);
        expect(close("FINISHED", true, at("2026-12-27T22:00:00Z"))).toBe(false);
        expect(periodCanClose("2026-12-27", [], monday, FOOTBALL)).toBe(true);
    });

    test("a running game and points still awaited hold it", () => {
        expect(close("IN_PLAY", true)).toBe(false);
        expect(close("FINISHED", false)).toBe(false);
    });

    test("a postponed or cancelled game does not hold it", () => {
        expect(close("POSTPONED", false)).toBe(true);
        expect(close("CANCELED", false)).toBe(true);
    });

    test("a stuck game is waited for 48 hours", () => {
        expect(close("IN_PLAY", false, at("2026-12-29T23:59:59Z"))).toBe(false);
        expect(close("IN_PLAY", false, at("2026-12-30T00:00:00Z"))).toBe(true);
    });
});

describe("the season of a tournament", () => {
    const game = (day: string, status: "FINISHED" | "TIMED" | "POSTPONED" | "CANCELED" = "FINISHED") => ({ day, status });

    test("NHL: no planned game, and the last one more than 7 days ago", () => {
        expect(seasonIsOver([game("2027-06-10")], "2027-06-17")).toBe(false);
        expect(seasonIsOver([game("2027-06-10")], "2027-06-18")).toBe(true);
        expect(seasonIsOver([game("2027-06-10"), game("2027-06-12", "CANCELED")], "2027-06-18")).toBe(true);
    });

    test("a game planned for today or later holds it", () => {
        expect(seasonIsOver([game("2027-04-10"), game("2027-06-18", "TIMED")], "2027-06-18")).toBe(false);
        expect(seasonIsOver([game("2027-04-10"), game("2027-06-30", "TIMED")], "2027-06-18")).toBe(false);
    });

    test("an unfinished game of the last 7 days holds it", () => {
        expect(seasonIsOver([game("2027-04-10"), game("2027-06-17", "TIMED")], "2027-06-18")).toBe(false);
        expect(seasonIsOver([game("2027-04-10"), game("2027-06-11", "POSTPONED")], "2027-06-18")).toBe(false);
    });

    test("a game that was never played does not hold it for ever", () => {
        expect(seasonIsOver([game("2027-06-15"), game("2027-01-10", "POSTPONED")], "2027-09-01")).toBe(true);
        expect(seasonIsOver([game("2027-04-10"), game("2027-06-10", "POSTPONED")], "2027-06-18")).toBe(true);
    });

    test("a season without a finished game is not over", () => {
        expect(seasonIsOver([], "2027-06-18")).toBe(false);
        expect(seasonIsOver([game("2027-01-05", "CANCELED")], "2027-06-18")).toBe(false);
    });

    test("football: the end date of the season must have passed too", () => {
        const groups = [game("2026-12-10")]; // the knockout games are not drawn yet
        expect(seasonIsOver(groups, "2026-12-30", "2027-05-29")).toBe(false);
        expect(seasonIsOver([game("2027-05-20")], "2027-05-29", "2027-05-29")).toBe(false);
        expect(seasonIsOver([game("2027-05-20")], "2027-05-30", "2027-05-29")).toBe(true);
        expect(seasonIsOver([game("2027-05-20")], "2027-05-30", null)).toBe(false);
    });
});

test("prizes are for accounts, Telegram players, and those of the widget with an email, each email once", () => {
    const row = (name: string, widget: boolean, email: string | null) => ({ name, widget, email });
    const ranking = [row("a", true, null), row("b", true, "x@x.com"), row("c", false, null), row("d", true, "x@x.com"), row("e", true, "y@y.com"), row("f", false, null)];
    expect(forPrizes(ranking).map((r) => r.name)).toEqual(["b", "c", "e", "f"]);
});
