"use server";

import { getIronSession, IronSession } from "iron-session";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import {
    EmailSchema,
    FormState,
    PasswordSchema,
    SignInFormSchema,
    SignUpFormSchema,
    UsernameSchema,
    sessionOptions,
} from "@/app/lib/auth/definitions";
import { EMPTY_SESSION_USER, SessionData } from "@/app/lib/auth/types";
import { NEXT_PARAM, safeNextPath } from "@/app/lib/auth/nextPath";
import { openSession } from "@/app/lib/auth/openSession";
import { isSessionCurrent } from "@/app/lib/auth/sessionVersion";
import { AuthService } from "@/app/server/services/auth/AuthService";
import { PasswordResetService } from "@/app/server/services/auth/PasswordResetService";
import { passwordResetMail } from "@/app/server/services/passwordResetMail";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";
import { friendlyMessage, logError } from "@/app/lib/errors";
import { UNKNOWN_IP, clientIpFromHeaders, consumeRateLimit } from "@/app/lib/rateLimit";

/**
 * Per-IP budget for sign-in, where password guessing lands. Five attempts per minute
 * leaves room for a mistyped password while capping a single IP at a few hundred
 * guesses an hour.
 */
const SIGN_IN_RATE_LIMIT = 5;
const SIGN_IN_RATE_WINDOW_MS = 60_000;

/**
 * Per-IP budget for sign-up. It leaks existence too (a distinct "email already
 * exists" error), but honest traffic is noisier here — password-policy retries,
 * typos, and a handful of friends registering from one NAT'd address — so the
 * budget is looser over a longer window rather than tight per minute.
 */
const SIGN_UP_RATE_LIMIT = 10;
const SIGN_UP_RATE_WINDOW_MS = 600_000;

/** Per-IP budget for recovery mails; PasswordResetService also limits them per account and per day. */
const RESET_RATE_LIMIT = 5;
const RESET_RATE_WINDOW_MS = 600_000;

/**
 * Meter one credential attempt against the caller's IP.
 *
 * Server actions get no Request object, so the incoming headers come from
 * next/headers instead. Keys are namespaced per action: a burned sign-in budget
 * must not lock a visitor out of sign-up, or vice versa.
 *
 * When no forwarded header is present the derived IP is a single shared constant —
 * every header-less caller lands in one bucket, so a handful of attempts would lock
 * out everyone else in that state (all of `next dev`, and production too if a request
 * ever reaches the container without passing through Caddy). Fall back to the submitted
 * email or username there: it still caps guessing against any one account, without letting one
 * visitor spend another's budget. Someone able to strip headers can already forge them,
 * so this trades no real protection away.
 */
async function allowAuthAttempt(
    action: "signIn" | "signUp" | "reset",
    limit: number,
    windowMs: number,
    subject: string,
): Promise<boolean> {
    const requestHeaders = await headers();
    const ip = clientIpFromHeaders(requestHeaders);
    const scope = ip === UNKNOWN_IP ? `user:${subject.trim().toLowerCase() || UNKNOWN_IP}` : ip;
    return consumeRateLimit(`auth:${action}:${scope}`, limit, windowMs).allowed;
}

/**
 * Next's ReadonlyRequestCookiesError is internal and not exported for `instanceof`,
 * so recognise it by the message it is constructed with (with a class-name check as
 * a cheap second signal).
 */
function isReadonlyCookieStoreError(err: unknown): boolean {
    if (!(err instanceof Error)) return false;
    return (
        err.constructor?.name === "ReadonlyRequestCookiesError"
        || err.message.includes("Cookies can only be modified")
    );
}

/**
 * Revoke the session, best-effort.
 *
 * iron-session's destroy() deletes the in-memory session keys first and only then
 * writes the expiring cookie. The in-memory clear is what enforces access control
 * for this request — the caller of getSession() already sees a logged-out session
 * either way. The cookie write only takes effect during a mutable request phase
 * (server action / route handler); Next 15 keeps the cookie store read-only while
 * rendering a page or layout and throws there. That throw is expected — the stale
 * cookie simply survives until the next mutating request, and every read of it
 * re-validates against the DB — so it must neither escape (it would 500 the render)
 * nor be logged as a failure.
 */
function revokeSession(session: IronSession<SessionData>, userId?: string): void {
    try {
        session.destroy();
    } catch (err) {
        if (isReadonlyCookieStoreError(err)) {
            return;
        }
        logError("actions/auth.getSession.cookieClearFailed", err, {
            userId,
            sessionClearedInMemory: true,
            cookieCleared: false,
        });
    }
}

export async function getSession(): Promise<IronSession<SessionData>> {
    const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
    if (!session.isLoggedIn) {
        session.isLoggedIn = false;
        session.user = { ...EMPTY_SESSION_USER };
        return session;
    }

    const userId = session.user?.userId;
    if (!userId) {
        revokeSession(session);
        return session;
    }

    // Only the lookup is guarded here — revocation is deliberately outside the try,
    // so a read-only cookie store can never be mislogged as a DB validation failure.
    let revoke = false;
    try {
        const user = await userRepository.findById(userId);
        // Answered: the user is gone, banned, or signed out everywhere → revoke the session now.
        revoke = !isSessionCurrent(user, session.sessionVersion);
        session.needsUsername = user?.usernameChosenAt === null;
    } catch (err) {
        // Unanswered: the lookup itself failed. Deliberate availability trade-off —
        // a DB blip must not sign every user out, so the session is kept even though
        // a ban/deletion cannot be confirmed until the next successful re-validation.
        logError("actions/auth.getSession.validateFailed", err, {
            userId,
            sessionKept: true,
        });
    }

    if (revoke) {
        revokeSession(session, userId);
    }
    return session;
}

/**
 * Map a known English service error message to a translation key.
 * Keeping the English message in throws lets logs stay readable;
 * this layer turns it into a user-facing localized string.
 */
function localizeAuthError(rawMessage: string): string | null {
    switch (rawMessage) {
        case "User with this email already exists":
            return "emailTaken";
        case "Invalid credentials":
            return "invalidCredentials";
        case "Account suspended":
            return "accountSuspended";
        default:
            return null;
    }
}

/** The schemas report keys under `auth.validation`. */
async function translateFieldErrors(errors: Record<string, string[] | undefined>): Promise<Record<string, string[]>> {
    const t = await getTranslations("auth.validation");
    return Object.fromEntries(Object.entries(errors).map(([field, keys]) => [field, (keys ?? []).map((k) => t(k))]));
}

/** Where the form wants to go after success. */
const nextOf = (formData: FormData) => safeNextPath(formData.get(NEXT_PARAM)?.toString());

export async function signUp(state: FormState, formData: FormData): Promise<FormState> {
    const t = await getTranslations("auth.errors");

    const email = formData.get(FormFieldsKeysEntity.signUpGroup.EMAIL)?.toString() ?? "";
    const password = formData.get(FormFieldsKeysEntity.signUpGroup.PASSWORD)?.toString() ?? "";
    const values = { email };

    // Metered before any validation or DB work, and regardless of outcome: limiting
    // only failures would let anyone holding one valid input probe the rest freely.
    if (!(await allowAuthAttempt("signUp", SIGN_UP_RATE_LIMIT, SIGN_UP_RATE_WINDOW_MS, email))) {
        return { success: false, message: t("tooManyAttempts"), values };
    }

    const validatedFields = SignUpFormSchema.safeParse({ email, password });
    if (!validatedFields.success) {
        return {
            success: false,
            message: t("fixHighlighted"),
            errors: await translateFieldErrors(validatedFields.error.flatten().fieldErrors),
            values,
        };
    }

    try {
        await openSession(await new AuthService().createUser(validatedFields.data));
    } catch (err) {
        logError("actions/auth.signUp", err, { email });
        const key = localizeAuthError(err instanceof Error ? err.message : "");
        return { success: false, message: key ? t(key) : friendlyMessage(err, t("registrationFailed")), values };
    }

    redirect(nextOf(formData));
}

export async function signIn(state: FormState, formData: FormData): Promise<FormState> {
    const t = await getTranslations("auth.errors");

    const identifier = formData.get(FormFieldsKeysEntity.signInGroup.IDENTIFIER)?.toString() ?? "";
    const password = formData.get(FormFieldsKeysEntity.signInGroup.PASSWORD)?.toString() ?? "";

    // Metered before any validation or argon2 verify, and regardless of outcome: a
    // successful attempt must consume budget too, otherwise an attacker with one
    // working account could enumerate the rest at will.
    if (!(await allowAuthAttempt("signIn", SIGN_IN_RATE_LIMIT, SIGN_IN_RATE_WINDOW_MS, identifier))) {
        return { success: false, message: t("tooManyAttempts") };
    }

    const validatedFields = SignInFormSchema.safeParse({ identifier, password });
    if (!validatedFields.success) {
        return {
            success: false,
            message: t("checkInputs"),
            errors: await translateFieldErrors(validatedFields.error.flatten().fieldErrors),
        };
    }

    try {
        await openSession(await new AuthService().signIn(validatedFields.data));
    } catch (err) {
        logError("actions/auth.signIn", err, { identifier });
        const key = localizeAuthError(err instanceof Error ? err.message : "");
        return { success: false, message: key ? t(key) : friendlyMessage(err, t("signInFailed")) };
    }

    redirect(nextOf(formData));
}

/**
 * One answer for every valid email: the visitor must not learn whether it has an account.
 * The lookup and the mail run after the response, so the timing does not tell either.
 */
export async function requestPasswordReset(state: FormState, formData: FormData): Promise<FormState> {
    const t = await getTranslations("auth.forgot");
    const tErrors = await getTranslations("auth.errors");
    const typed = formData.get(FormFieldsKeysEntity.resetGroup.EMAIL)?.toString() ?? "";
    const values = { email: typed };

    if (!(await allowAuthAttempt("reset", RESET_RATE_LIMIT, RESET_RATE_WINDOW_MS, typed))) {
        return { success: false, message: tErrors("tooManyAttempts"), values };
    }

    const email = EmailSchema.safeParse(typed);
    if (!email.success) {
        const errors = await translateFieldErrors({ email: ["emailInvalid"] });
        return { success: false, message: tErrors("fixHighlighted"), errors, values };
    }

    const tMail = await getTranslations("email.passwordReset");
    after(() => new PasswordResetService().request(email.data, (url) => passwordResetMail(tMail, url)));
    return { success: true, message: t("sent") };
}

export async function resetPassword(state: FormState, formData: FormData): Promise<FormState> {
    const t = await getTranslations("auth.reset");
    const tErrors = await getTranslations("auth.errors");

    const password = PasswordSchema.safeParse(formData.get(FormFieldsKeysEntity.resetGroup.PASSWORD)?.toString() ?? "");
    if (!password.success) {
        const errors = await translateFieldErrors({ password: password.error.issues.map((issue) => issue.message) });
        return { success: false, message: tErrors("fixHighlighted"), errors };
    }

    try {
        const token = formData.get(FormFieldsKeysEntity.resetGroup.TOKEN)?.toString() ?? "";
        const signedIn = await new PasswordResetService().reset(token, password.data);
        if (!signedIn) return { success: false, message: t("expired") };
        await openSession(signedIn);
    } catch (err) {
        logError("actions/auth.resetPassword", err);
        return { success: false, message: t("failed") };
    }

    redirect("/dashboard");
}

/** The one-time username step on /welcome. */
export async function chooseUsername(state: FormState, formData: FormData): Promise<FormState> {
    const session = await getSession();
    if (!session.isLoggedIn) redirect("/login");

    const t = await getTranslations("auth.errors");
    const typed = formData.get(FormFieldsKeysEntity.usernameGroup.USERNAME)?.toString() ?? "";
    const fail = async (errorKey: string): Promise<FormState> => ({
        success: false,
        message: t("fixHighlighted"),
        errors: await translateFieldErrors({ userName: [errorKey] }),
        values: { userName: typed },
    });

    const parsed = UsernameSchema.safeParse(typed);
    if (!parsed.success) return fail("usernameFormat");

    try {
        const result = await userRepository.chooseUsername(session.user.userId, parsed.data);
        if (result === "taken") return fail("usernameTaken");
        if (result === "ok") {
            session.user = { ...session.user, userName: parsed.data };
            await session.save();
        }
    } catch (err) {
        logError("actions/auth.chooseUsername", err, { userId: session.user.userId });
        return { success: false, message: t("usernameFailed"), values: { userName: typed } };
    }

    redirect(nextOf(formData));
}

export async function signOut() {
    try {
        const session = await getSession();
        const { locale } = session;
        session.destroy();
        if (locale) {
            // The language choice shares the session cookie; keep it after sign-out.
            session.locale = locale;
            await session.save();
        }
    } catch (err) {
        logError("actions/auth.signOut", err);
    }
}
