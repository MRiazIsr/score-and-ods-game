import { beforeEach, expect, mock, test } from "bun:test";

let session: unknown;
const placeSlip = mock(async (): Promise<unknown> => ({ ok: true }));
mock.module("@/app/actions/auth", () => ({ getSession: async () => session }));
mock.module("@/app/server/db/repositories/betRepository", () => ({ betRepository: { placeSlip }, ROUND_BUDGET: 1000 }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
const { placeBet } = await import("./bets");

const input = {
    roundId: "6f1c1c1e-8a57-4a39-9a55-0d6d2c3c1a11",
    stake: 100,
    picks: [{ matchId: 1, pick: "HOME" as const, odds: "1.85" }],
};

beforeEach(() => {
    session = { isLoggedIn: true, user: { userId: "u1" } };
    placeSlip.mockClear();
});

test("a valid slip is placed for the signed-in player", async () => {
    expect(await placeBet(input)).toEqual({ success: true, message: "placed" });
    expect(placeSlip).toHaveBeenCalledWith("u1", input.roundId, 100, input.picks);
});

test("a signed-out visitor cannot bet", async () => {
    session = { isLoggedIn: false };
    expect(await placeBet(input)).toEqual({ success: false, message: "signIn" });
    expect(placeSlip).not.toHaveBeenCalled();
});

for (const bad of [{ stake: 0 }, { stake: -5 }, { stake: 1.5 }, { stake: "100" }, { stake: 3e9 }, { picks: [] }, { roundId: "x" }]) {
    test(`${JSON.stringify(bad)} is rejected before the database`, async () => {
        expect(await placeBet({ ...input, ...bad } as typeof input)).toEqual({ success: false, message: "invalid" });
        expect(placeSlip).not.toHaveBeenCalled();
    });
}

test("each refusal has its own message", async () => {
    for (const reason of ["closed", "oddsChanged", "insufficient"]) {
        placeSlip.mockImplementationOnce(async () => ({ ok: false, reason }));
        expect(await placeBet(input)).toEqual({ success: false, message: reason });
    }
    placeSlip.mockImplementationOnce(async () => {
        throw new Error("db is down");
    });
    expect(await placeBet(input)).toEqual({ success: false, message: "failed" });
});
