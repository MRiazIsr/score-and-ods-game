import { beforeEach, expect, mock, test } from "bun:test";

const save = mock(async () => true);
mock.module("@/app/actions/auth", () => ({
    getSession: async () => ({ isLoggedIn: true, user: { userId: "u1" } }),
}));
mock.module("@/app/server/services/auth/CompetitionsService", () => ({
    CompetitionsService: class {
        saveMatchScore = save;
    },
}));
const revalidatePath = mock(() => {});
mock.module("next/cache", () => ({ revalidatePath }));
mock.module("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
const { saveMatchScore } = await import("./matches");

function submit(homeScore: string, awayScore: string) {
    const form = new FormData();
    Object.entries({ competitionId: "2021", matchId: "1", matchDay: "17", homeScore, awayScore }).forEach(
        ([k, v]) => form.set(k, v),
    );
    return saveMatchScore(undefined, form);
}

beforeEach(() => {
    save.mockClear();
    revalidatePath.mockClear();
});

for (const [home, away] of [["-7", "1"], ["1", "100"], ["", "1"], ["abc", "1"]]) {
    test(`score "${home}:${away}" is rejected`, async () => {
        expect(await submit(home, away)).toEqual({ success: false, message: "invalid" });
        expect(save).not.toHaveBeenCalled();
    });
}

test("scores from 0 to 99 are saved, and the preloaded pages are dropped", async () => {
    expect(await submit("0", "99")).toEqual({ success: true, message: "saved" });
    expect(save).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledTimes(1);
});

test("a late pick gets its own message, any other failure a generic one", async () => {
    save.mockImplementationOnce(async () => {
        throw new Error("Match has already started");
    });
    expect(await submit("1", "0")).toEqual({ success: false, message: "started" });

    save.mockImplementationOnce(async () => {
        throw new Error("connect ECONNREFUSED 10.0.0.1");
    });
    expect(await submit("1", "0")).toEqual({ success: false, message: "failed" });
});
