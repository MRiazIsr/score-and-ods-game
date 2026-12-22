import { expect, test } from "bun:test";

// definitions.ts reads the session settings on import; the Docker build has none when it runs the tests.
process.env.SESSION_PASSWORD ??= "test-only-password-with-32-characters";
process.env.SESSION_COOKIE_NAME ??= "test_session";
const { SignInFormSchema, SignUpFormSchema, UsernameSchema } = await import("./definitions");

test("emails and usernames are trimmed and lower-cased", () => {
    expect(SignInFormSchema.parse({ identifier: "  Mark@X.com ", password: "x" }).identifier).toBe("mark@x.com");
    expect(SignUpFormSchema.parse({ email: " Mark@X.com ", password: "Passw0rd!" }).email).toBe("mark@x.com");
});

test("validation messages are translation keys", () => {
    const errors = SignUpFormSchema.safeParse({ email: "nope", password: "short" }).error?.flatten().fieldErrors;
    expect(errors?.email).toEqual(["emailInvalid"]);
    expect(errors?.password).toEqual(["passwordMin", "passwordNumber", "passwordSpecial"]);
    const signIn = SignInFormSchema.safeParse({ identifier: " ", password: "" }).error?.flatten().fieldErrors;
    expect(signIn).toEqual({ identifier: ["required"], password: ["required"] });
});

test("a username is 2 to 32 characters of a-z, 0-9 and _", () => {
    expect(UsernameSchema.parse(" Mark_1 ")).toBe("mark_1");
    for (const bad of ["a", "x".repeat(33), "mark!", "марк", ""]) {
        expect(UsernameSchema.safeParse(bad).error?.issues[0].message).toBe("usernameFormat");
    }
});
