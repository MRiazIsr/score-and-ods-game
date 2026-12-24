import { expect, test } from "bun:test";
import { leaderboardRows, sumBank } from "./betBank";

test("the bank is the season budget, the grants and the settled profit without the open stakes", () => {
    const slips = [{ stake: 100, payout: 0 }, { stake: 100, payout: 230 }, { stake: 50, payout: null }];
    expect(sumBank(2000, slips)).toEqual({ bank: 6980, inPlay: 50, profit: 30 });
    expect(sumBank(0, [])).toEqual({ bank: 5000, inPlay: 0, profit: 0 });
});

test("the table ranks by settled profit, then by slips won, then by name", () => {
    const user = (username: string, ...slips: { stake: number; payout: number | null }[]) => ({ id: username, username, tag: null, slips });
    const rows = leaderboardRows(1000, [
        user("zoe", { stake: 10, payout: 10 }), // returned: settled, but not won
        user("adam", { stake: 10, payout: 10 }),
        user("rich", { stake: 100, payout: 300 }, { stake: 5000, payout: null }),
        user("two", { stake: 100, payout: 200 }, { stake: 100, payout: 200 }, { stake: 200, payout: 0 }),
        user("poor", { stake: 100, payout: 0 }),
    ]);
    expect(rows.map((r) => [r.username, r.profit, r.won, r.settled])).toEqual([["rich", 200, 1, 1], ["two", 0, 2, 3], ["adam", 0, 0, 1], ["zoe", 0, 0, 1], ["poor", -100, 0, 1]]);
    expect(rows[0]).toMatchObject({ userId: "rich", bank: 1200, inPlay: 5000 });
});
