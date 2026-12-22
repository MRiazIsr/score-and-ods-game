import { expect, test } from "bun:test";
import { usernameRefusal } from "./usernameRefusal";

const refused = { success: false, errors: { userName: ["taken"] }, values: { userName: "mark" } };

test("the server's refusal beats the live check while the username is the same", () => {
    expect(usernameRefusal(refused, "mark")).toEqual(["taken"]);
});

test("it is over as soon as the player types another username", () => {
    expect(usernameRefusal(refused, "mark2")).toBeUndefined();
    expect(usernameRefusal(undefined, "mark")).toBeUndefined();
});
