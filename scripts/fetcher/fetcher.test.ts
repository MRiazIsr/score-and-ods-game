import { expect, test } from "bun:test";
import axios, { AxiosError, AxiosHeaders } from "axios";
import { describeError } from "./apiClient";
import { normalizeStatus } from "./syncMatches";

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
