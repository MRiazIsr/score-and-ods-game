import { expect, test } from "bun:test";
import en from "../../../../messages/en.json";
import ru from "../../../../messages/ru.json";

process.env.SESSION_PASSWORD ??= "test-only-session-password-0123456789";
process.env.SESSION_COOKIE_NAME ??= "test";
const { fieldErrorsOf, SignInFormSchema, SignUpFormSchema } = await import("./definitions");

const bad = [
    SignUpFormSchema.safeParse({ tag: "x".repeat(65), email: "x", userName: "Ж", password: "" }),
    SignUpFormSchema.safeParse({ email: "a@b.co", userName: "x".repeat(33), password: "" }),
    SignInFormSchema.safeParse({ userName: "", password: "" }),
];

for (const [locale, { auth }] of Object.entries({ en, ru })) {
    test(`every field error has a text in ${locale}`, () => {
        const texts: Record<string, string> = auth.validation;
        for (const result of bad) {
            expect(result.success).toBe(false);
            const shown = Object.values(fieldErrorsOf(result.error!, (key) => texts[key])).flat();
            expect(shown.length).toBeGreaterThan(1);
            for (const text of shown) expect(text).toBeString();
        }
    });
}
