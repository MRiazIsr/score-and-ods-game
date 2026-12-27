import { beforeEach, expect, mock, test } from "bun:test";

let session: unknown;
const placeSlips = mock(async (..._args: unknown[]): Promise<unknown> => ({ ok: true }));
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/nhlBetRepository", () => ({ nhlBetRepository: { placeSlips } }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key, getLocale: async () => "en" }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const { getNhlBetsData, placeNhlBets } = await import("./nhlBets");

const roundId = "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11";
const home = { matchId: 2026020602, pick: "HOME" as const, odds: "2.30", line: "6.5" };
const over = { matchId: 2026020603, pick: "OVER" as const, odds: "1.82", line: "6.5" };
const place = (stake: number, ...picks: object[]) => placeNhlBets({ roundId, slips: [{ stake, picks }] } as never);

beforeEach(() => {
    session = { isLoggedIn: true, user: { userId: "u1" } };
    placeSlips.mockClear();
});

test("a single and an express are placed for the player of the session", async () => {
    expect(await placeNhlBets({ roundId, slips: [{ stake: 100, picks: [home] }, { stake: 50, picks: [home, over] }] })).toEqual({ success: true, message: "placed" });
    const [h, o] = [{ gameId: 2026020602, pick: "HOME", odds: "2.30", line: "6.5" }, { gameId: 2026020603, pick: "OVER", odds: "1.82", line: "6.5" }];
    expect(placeSlips).toHaveBeenCalledWith("u1", roundId, [{ stake: 100, picks: [h] }, { stake: 50, picks: [h, o] }]);
});

test("a game without a total has no line", async () => {
    await place(10, { matchId: 1, pick: "DRAW", odds: "4.20" });
    expect(placeSlips.mock.calls[0][2]).toEqual([{ stake: 10, picks: [{ gameId: 1, pick: "DRAW", odds: "4.20", line: null }] }]);
});

test("a signed-out visitor cannot bet, nor see the bets", async () => {
    session = { isLoggedIn: false };
    expect(await getNhlBetsData()).toBeNull();
    expect(await place(10, home)).toEqual({ success: false, message: "signIn" });
    expect(placeSlips).not.toHaveBeenCalled();
});

test("malformed bets never reach the database", async () => {
    for (const stake of [0, 1.5, -1, 2 ** 31]) expect(await place(stake, home)).toEqual({ success: false, message: "invalid" });
    for (const wrong of [{ pick: "OVER_2_5" }, { odds: "2.3" }, { odds: 2.3 }, { line: "6.25" }, { line: "x" }, { matchId: "1" }]) {
        expect(await place(10, { ...home, ...wrong })).toEqual({ success: false, message: "invalid" });
    }
    expect(await place(10)).toEqual({ success: false, message: "invalid" });
    expect(await placeNhlBets({ roundId: "1", slips: [{ stake: 1, picks: [home] }] })).toEqual({ success: false, message: "invalid" });
    expect(await placeNhlBets(null as never)).toEqual({ success: false, message: "invalid" });
    expect(placeSlips).not.toHaveBeenCalled();
});

test("every refusal has its message", async () => {
    for (const reason of ["closed", "oddsChanged", "insufficient", "invalid"]) {
        placeSlips.mockImplementationOnce(async () => ({ ok: false, reason }));
        expect(await place(10, home)).toEqual({ success: false, message: reason });
    }
    placeSlips.mockImplementationOnce(async () => {
        throw new Error("database");
    });
    expect(await place(10, home)).toEqual({ success: false, message: "failed" });
});
