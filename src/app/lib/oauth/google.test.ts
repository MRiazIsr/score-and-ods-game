import { afterEach, expect, spyOn, test } from "bun:test";
import { fetchProfile } from "./google";

const fetchSpy = spyOn(globalThis, "fetch");
afterEach(() => {
    fetchSpy.mockRestore();
});

test("the Google email is lower-cased like every stored email", async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ sub: "g1", email: "Mark@X.com", email_verified: true }));
    expect((await fetchProfile("token")).email).toBe("mark@x.com");
});
