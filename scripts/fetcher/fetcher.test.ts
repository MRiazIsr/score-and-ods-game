import { expect, test } from "bun:test";
import axios, { AxiosError, AxiosHeaders, type AxiosInstance } from "axios";
import { describeError } from "./apiClient";
import { normalizeStatus, syncMatches } from "./syncMatches";
import { syncScorers } from "./syncScorers";
import { syncStandings } from "./syncStandings";

test("an awarded match counts as finished, so its predictions get scored", () => {
    expect(normalizeStatus("AWARDED")).toBe("FINISHED");
});

test("extra time and penalties are still a live match", () => {
    expect(normalizeStatus("EXTRA_TIME")).toBe("IN_PLAY");
    expect(normalizeStatus("PENALTY_SHOOTOUT")).toBe("IN_PLAY");
});

test("known statuses keep their meaning", () => {
    expect(normalizeStatus("TIMED")).toBe("TIMED");
    expect(normalizeStatus("CANCELLED")).toBe("CANCELED");
});

test("a failed API call is logged without the API key", () => {
    const config = { url: "/competitions/2021", headers: new AxiosHeaders({ "X-Auth-Token": "SECRET" }) };
    const err = new AxiosError("Request failed", "ERR_BAD_REQUEST", config, {}, {
        status: 400,
        statusText: "",
        headers: {},
        config,
        data: { message: "Your API token is invalid." },
    });
    expect(axios.isAxiosError(err)).toBe(true);

    const logged = Bun.inspect(describeError(err));
    expect(logged).not.toContain("SECRET");
    expect(logged).toContain("400");
    expect(logged).toContain("/competitions/2021");
    expect(logged).toContain("Your API token is invalid.");
});

test("other errors are logged as they are", () => {
    const err = new Error("db is down");
    expect(describeError(err)).toBe(err);
});

// On 2026-08-29 the API already named the new season, but still gave the matches of the old one by default.
test("matches, standings and scorers are asked for by season", async () => {
    const asked: unknown[] = [];
    const api = {
        get: async (url: string, config?: { params?: unknown }) => {
            asked.push([url, config?.params]);
            return { data: { matches: [], standings: [], scorers: [] } };
        },
    } as unknown as AxiosInstance;

    await syncMatches(api, 2001, "season-id", 2026);
    await syncStandings(api, 2001, "season-id", 2026);
    await syncScorers(api, 2001, "season-id", 2026);

    expect(asked).toEqual([
        ["/competitions/2001/matches", { season: 2026 }],
        ["/competitions/2001/standings", { season: 2026 }],
        ["/competitions/2001/scorers", { season: 2026 }],
    ]);
});

const scorersAnswer = (status: number) =>
    syncScorers({ get: () => Promise.reject({ response: { status } }) } as unknown as AxiosInstance, 2021, "season");

test("scorers outside the plan do not fail the sync", async () => {
    await expect(scorersAnswer(403)).resolves.toBeUndefined();
    await expect(scorersAnswer(404)).resolves.toBeUndefined();
});

test("other scorers errors still fail the sync", async () => {
    await expect(scorersAnswer(500)).rejects.toMatchObject({ response: { status: 500 } });
});
