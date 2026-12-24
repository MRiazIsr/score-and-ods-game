import { expect, test } from "bun:test";
import type { FeedItem } from "@/app/server/modules/feed/types";
import { mergeFeed } from "./homeFeed";

const football = (id: number, startsAt: string) => ({ sport: "football", startsAt, match: { id } }) as FeedItem;
const hockey = (id: number, startsAt: string) => ({ sport: "hockey", startsAt, game: { id } }) as FeedItem;
const ids = (items: FeedItem[]) => items.map((i) => (i.sport === "football" ? `f${i.match.id}` : `h${i.game.id}`));

test("matches of all lists go by time", () => {
    expect(ids(mergeFeed([[football(1, "2026-12-27")], [hockey(2, "2026-12-26"), hockey(3, "2026-12-28")]], [], 10))).toEqual(["h2", "f1", "h3"]);
    expect(ids(mergeFeed([[football(1, "2026-12-27")], [hockey(2, "2026-12-26")]], [], 10, true))).toEqual(["f1", "h2"]);
});

test("a match of a favourite team in a shown tournament comes once, but equal ids of two sports are two matches", () => {
    expect(ids(mergeFeed([[football(1, "2026-12-26")]], [football(1, "2026-12-26"), hockey(1, "2026-12-27")], 10))).toEqual(["f1", "h1"]);
});

test("the limit keeps the nearest matches of the favourites and does not touch the tournaments", () => {
    const favorites = [football(1, "2026-12-29"), hockey(2, "2026-12-27"), hockey(3, "2026-12-28")];
    expect(ids(mergeFeed([[football(4, "2026-12-30")]], favorites, 2))).toEqual(["h2", "h3", "f4"]);
    expect(ids(mergeFeed([], favorites, 2, true))).toEqual(["f1", "h3"]);
});
