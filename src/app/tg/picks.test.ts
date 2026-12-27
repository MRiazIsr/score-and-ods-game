import { describe, expect, test } from "bun:test";
import { afterSave, changedPicks, countIncomplete, type Game, isIncomplete, isOpen, isWhole, nextStart, openFirst, withResults } from "./picks";

const NOW = Date.parse("2026-12-27T20:00:00Z");
const game = (id: number, over: Partial<Game> = {}): Game => ({
    id,
    startsAt: "2026-12-27T23:00:00.000Z",
    status: "TIMED",
    open: true,
    home: { name: "Бостон", logo: "" },
    away: { name: "Айлендерс", logo: "" },
    regulation: null,
    final: null,
    pick: null,
    points: null,
    ...over,
});

test("the widget has the open games first", () => {
    const inPlay = game(1, { startsAt: "2026-12-27T19:00:00.000Z", status: "IN_PLAY", open: false });
    expect(openFirst([inPlay, game(2), game(3)], NOW).map((g) => g.id)).toEqual([2, 3, 1]);
});

describe("isOpen", () => {
    test("until the start, also when the server's answer is older", () => {
        const start = Date.parse(game(1).startsAt);
        expect(isOpen(game(1), start - 1)).toBe(true);
        expect(isOpen(game(1), start)).toBe(false);
    });

    test("closed by the server or no longer in the league", () => {
        expect(isOpen(game(1, { open: false }), NOW)).toBe(false);
        expect(isOpen(game(1, { gone: true }), NOW)).toBe(false);
    });
});

describe("changedPicks", () => {
    test("only complete ones that differ from the saved pick", () => {
        const games = [
            game(1), // nothing typed
            game(2),
            game(3, { pick: { home: 2, away: 2 } }), // typed the same
            game(4, { pick: { home: 2, away: 2 } }),
            game(5), // half
        ];
        const typed = {
            2: { home: 0, away: 0 },
            3: { home: 2, away: 2 },
            4: { home: 2, away: 3 },
            5: { home: 1, away: null },
        };
        expect(changedPicks(games, typed, true, NOW)).toEqual([
            { gameId: 2, home: 0, away: 0 },
            { gameId: 4, home: 2, away: 3 },
        ]);
    });

    test("not of a game that has started, nor of one that left the list", () => {
        const typed = { 1: { home: 1, away: 0 }, 2: { home: 1, away: 0 }, 9: { home: 1, away: 0 } };
        const games = [game(1, { startsAt: "2026-12-27T19:59:00Z" }), game(2, { gone: true })];
        expect(changedPicks(games, typed, true, NOW)).toEqual([]);
    });

    test("before joining also the saved ones: they may be from another channel", () => {
        const pick = { home: 2, away: 1 };
        const games = [
            game(1, { pick }),
            game(2, { pick }), // changed
            game(3, { pick }), // half wiped
            game(4, { pick, startsAt: "2026-12-27T19:59:00Z" }),
            game(5, { pick, open: false }),
            game(6),
        ];
        const typed = { 2: { home: 0, away: 0 }, 3: { home: null, away: 1 } };
        expect(changedPicks(games, typed, false, NOW)).toEqual([{ gameId: 1, ...pick }, { gameId: 2, home: 0, away: 0 }]);
        expect(changedPicks(games, typed, true, NOW)).toEqual([{ gameId: 2, home: 0, away: 0 }]);
        expect(changedPicks(games, {}, false, NOW)).toHaveLength(3);
        expect(changedPicks(games, {}, true, NOW)).toEqual([]);
    });
});

describe("isIncomplete", () => {
    test("half filled, or a saved pick wiped out", () => {
        expect(isIncomplete(game(1), { 1: { home: null, away: 2 } })).toBe(true);
        expect(isIncomplete(game(1, { pick: { home: 1, away: 1 } }), { 1: { home: null, away: null } })).toBe(true);
    });

    test("not when empty, complete or untouched", () => {
        expect(isIncomplete(game(1), {})).toBe(false);
        expect(isIncomplete(game(1), { 1: { home: null, away: null } })).toBe(false);
        expect(isIncomplete(game(1), { 1: { home: 0, away: 0 } })).toBe(false);
        expect(isIncomplete(game(1, { pick: { home: 1, away: 1 } }), {})).toBe(false);
    });
});

describe("countIncomplete", () => {
    test("only open games", () => {
        const games = [
            game(1),
            game(2, { pick: { home: 1, away: 1 } }), // wiped
            game(3), // complete
            game(4, { startsAt: "2026-12-27T19:59:00Z" }),
            game(5, { gone: true }),
            game(6), // untouched
        ];
        const half = { home: 1, away: null };
        const typed = { 1: half, 2: { home: null, away: null }, 3: { home: 1, away: 0 }, 4: half, 5: half };
        expect(countIncomplete(games, typed, NOW)).toBe(2);
        expect(countIncomplete(games, {}, NOW)).toBe(0);
    });
});

describe("isWhole", () => {
    test("whole numbers and empty fields", () => {
        expect(isWhole({ home: 0, away: 99 })).toBe(true);
        expect(isWhole({ home: null, away: 3 })).toBe(true);
        expect(isWhole({ home: 2.5, away: 3 })).toBe(false);
        expect(isWhole({ home: null, away: 0.1 })).toBe(false);
    });
});

describe("the server's answer", () => {
    const sent = [{ gameId: 1, home: 3, away: 2 }, { gameId: 2, home: 1, away: 1 }, { gameId: 3, home: 0, away: 1 }];
    const results = [
        { gameId: 1, result: "saved" as const },
        { gameId: 2, result: "closed" as const },
        { gameId: 3, result: "unknown" as const },
    ];

    test("each game gets its own result", () => {
        const old = { home: 5, away: 5 };
        const [saved, closed, unknown, other] = withResults([game(1), game(2, { pick: old }), game(3), game(4)], sent, results);
        expect(saved).toEqual(game(1, { pick: { home: 3, away: 2 } }));
        expect(closed).toEqual(game(2, { pick: old, open: false }));
        expect(unknown).toEqual(game(3, { gone: true }));
        expect(other).toEqual(game(4));
    });

    test("typed scores stay unless they are the saved ones", () => {
        const typed = { 1: { home: 3, away: 2 }, 2: { home: 1, away: 1 }, 4: { home: 2, away: null } };
        expect(afterSave(typed, sent, results)).toEqual({ 2: { home: 1, away: 1 }, 4: { home: 2, away: null } });
        // changed while the request was on its way
        expect(afterSave({ 1: { home: 4, away: 2 } }, sent, results)).toEqual({ 1: { home: 4, away: 2 } });
    });
});

describe("nextStart", () => {
    test("the earliest start of an open game", () => {
        const games = [
            game(1, { startsAt: "2026-12-27T19:00:00Z" }),
            game(2, { startsAt: "2026-12-27T21:00:00Z", open: false }),
            game(3, { startsAt: "2026-12-28T01:00:00Z" }),
            game(4, { startsAt: "2026-12-27T22:00:00Z" }),
        ];
        expect(nextStart(games, NOW)).toBe(Date.parse("2026-12-27T22:00:00Z"));
    });

    test("null when nothing is open", () => {
        expect(nextStart([game(1, { open: false })], NOW)).toBeNull();
        expect(nextStart([], NOW)).toBeNull();
    });
});
