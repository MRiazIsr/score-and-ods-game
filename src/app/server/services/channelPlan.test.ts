import { expect, test } from "bun:test";
import type { PostGame } from "./channelTexts";
import { postNowEffect } from "./channelPlan";

const game = (id: number): PostGame => {
    const team = { abbrev: "BOS", shortName: "Bruins" };
    return { id, startsAt: new Date("2026-12-27T00:00:00Z"), home: team, away: team };
};
/** At noon in Moscow. */
const scheduled = (day: string, ...ids: number[]) => ({ at: new Date(`${day}T09:00:00Z`), games: ids.map(game) });
const now = (day: string, ...ids: number[]) => ({ day, games: ids.map(game) });
const effect = (plan: Parameters<typeof postNowEffect>[0], zone = "Europe/Moscow") => {
    const { replacesScheduled, notScheduled } = postNowEffect(plan, zone);
    return [replacesScheduled, notScheduled.map((g) => g.id)];
};

test("current day: the scheduled post of the next day still comes, and only the games it lacks need the button", () => {
    expect(effect({ now: now("2026-12-26", 1, 2, 3), scheduled: scheduled("2026-12-27", 3, 4) })).toEqual([false, [1, 2]]);
});

test("a following day with a scheduled post: that post is replaced", () => {
    expect(effect({ now: now("2026-12-27", 1, 2), scheduled: scheduled("2026-12-27", 1, 2) })).toEqual([true, []]);
});

test("a following day that already has a post: nothing is replaced, and the games do not go out by themselves", () => {
    expect(effect({ now: now("2026-12-27", 3, 4, 5), scheduled: scheduled("2026-12-29", 6) })).toEqual([false, [3, 4, 5]]);
});

test("nothing scheduled, or nothing to post", () => {
    expect(effect({ now: now("2026-12-27", 1), scheduled: null })).toEqual([false, [1]]);
    expect(effect({ now: null, scheduled: null })).toEqual([false, []]);
});

test("the day of the scheduled post is the one in the channel's zone", () => {
    const at = { at: new Date("2026-12-26T23:30:00Z"), games: [game(1)] };
    expect(effect({ now: now("2026-12-27", 1), scheduled: at }, "Asia/Vladivostok")).toEqual([true, []]);
    expect(effect({ now: now("2026-12-27", 1), scheduled: at }, "UTC")).toEqual([false, []]);
});
