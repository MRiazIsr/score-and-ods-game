import { beforeEach, expect, mock, test } from "bun:test";

let session: unknown;
const placeSlips = mock(async (): Promise<unknown> => ({ ok: true }));
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/betRepository", () => ({ betRepository: { placeSlips }, ROUND_BUDGET: 1000, SEASON_BUDGET: 5000 }));
const revalidatePath = mock(() => {});
mock.module("next/cache", () => ({ revalidatePath }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
const { placeBets } = await import("./bets");

const input = {
    roundId: "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11",
    slips: [
        { stake: 100, picks: [{ matchId: 1, pick: "HOME" as const, odds: "1.85" }] },
        { stake: 50, picks: [{ matchId: 1, pick: "OVER_2_5" as const, odds: "1.90" }] },
    ],
};
const withSlip = (over: object) => ({ slips: [input.slips[0], { ...input.slips[1], ...over }] });

beforeEach(() => {
    session = { isLoggedIn: true, user: { userId: "u1" } };
    placeSlips.mockClear();
    revalidatePath.mockClear();
});

test("valid slips are placed together for the signed-in player, and the preloaded page is dropped", async () => {
    expect(await placeBets(input)).toEqual({ success: true, message: "placed" });
    expect(placeSlips).toHaveBeenCalledWith("u1", input.roundId, input.slips);
    expect(revalidatePath).toHaveBeenCalledTimes(1);
});

test("a signed-out visitor cannot bet", async () => {
    session = { isLoggedIn: false };
    expect(await placeBets(input)).toEqual({ success: false, message: "signIn" });
    expect(placeSlips).not.toHaveBeenCalled();
});

for (const bad of [
    withSlip({ stake: 0 }), withSlip({ stake: -5 }), withSlip({ stake: 1.5 }), withSlip({ stake: "100" }), withSlip({ stake: 3e9 }),
    withSlip({ picks: [] }), withSlip({ picks: [{ matchId: 1, pick: "CORNERS", odds: "1.90" }] }), { slips: [] }, { roundId: "x" },
]) {
    test(`${JSON.stringify(bad)} is rejected before the database`, async () => {
        expect(await placeBets({ ...input, ...bad } as typeof input)).toEqual({ success: false, message: "invalid" });
        expect(placeSlips).not.toHaveBeenCalled();
    });
}

test("each refusal has its own message", async () => {
    for (const reason of ["closed", "oddsChanged", "insufficient"]) {
        placeSlips.mockImplementationOnce(async () => ({ ok: false, reason }));
        expect(await placeBets(input)).toEqual({ success: false, message: reason });
    }
    placeSlips.mockImplementationOnce(async () => {
        throw new Error("db is down");
    });
    expect(await placeBets(input)).toEqual({ success: false, message: "failed" });
});
