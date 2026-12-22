"use server";

import { getIronSession, IronSession } from "iron-session";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FormState, SignInFormSchema, SignUpFormSchema, sessionOptions } from "@/app/lib/auth/definitions";
import { EMPTY_SESSION_USER, SessionData } from "@/app/lib/auth/types";
import { AuthService } from "@/app/server/services/auth/AuthService";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";
import { friendlyMessage, logError } from "@/app/lib/errors";
import { UNKNOWN_IP, clientIpFromHeaders, consumeRateLimit } from "@/app/lib/rateLimit";

/**
 * Per-IP budget for sign-in. This is the account-enumeration surface: the action
 * answers "Account suspended" before any password check, and the argon2 verify
 * makes a username hit measurably slower than a miss — both are probeable without
 * ever knowing a password. It is also where password guessing lands. Five attempts
 * per minute leaves room for a mistyped password while capping a single IP at a
 * few hundred guesses an hour.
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
 * username there: it still caps guessing against any one account, without letting one
 * visitor spend another's budget. Someone able to strip headers can already forge them,
 * so this trades no real protection away.
 */
async function allowAuthAttempt(
    action: "signIn" | "signUp",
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
        // Answered: the user is gone (deleted) or banned → revoke the session now.
        revoke = !user || user.isBanned;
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
        case "User with this username already exists":
            return "usernameTaken";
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

export async function signUp(state: FormState, formData: FormData): Promise<FormState> {
    const t = await getTranslations("auth.errors");

    const formFields = {
        tag: formData.get(FormFieldsKeysEntity.signUpGroup.TAG)?.toString() ?? "",
        email: formData.get(FormFieldsKeysEntity.signUpGroup.EMAIL)?.toString() ?? "",
        userName: formData.get(FormFieldsKeysEntity.signUpGroup.USERNAME)?.toString() ?? "",
        password: formData.get(FormFieldsKeysEntity.signUpGroup.PASSWORD)?.toString() ?? "",
    };

    // Metered before any validation or DB work, and regardless of outcome: limiting
    // only failures would let anyone holding one valid input probe the rest freely.
    if (!(await allowAuthAttempt("signUp", SIGN_UP_RATE_LIMIT, SIGN_UP_RATE_WINDOW_MS, formFields.userName))) {
        return {
            success: false,
            message: t("tooManyAttempts"),
            values: formFields,
        };
    }

    const validatedFields = SignUpFormSchema.safeParse(formFields);

    if (!validatedFields.success) {
        const fieldErrors = validatedFields.error.flatten().fieldErrors;
        const cleanValues = {
            ...formFields,
            ...Object.keys(fieldErrors).reduce(
                (acc, key) => ({ ...acc, [key]: undefined }),
                {},
            ),
        };
        return {
            message: t("fixHighlighted"),
            success: false,
            errors: fieldErrors,
            values: cleanValues,
        };
    }

    try {
        const authService = new AuthService();
        const sessionUser = await authService.createUser(validatedFields.data);

        const session = await getSession();
        session.isLoggedIn = true;
        session.user = sessionUser;
        await session.save();
    } catch (err) {
        logError("actions/auth.signUp", err, {
            userName: formFields.userName,
            email: formFields.email,
        });
        const raw = err instanceof Error ? err.message : "";
        const key = localizeAuthError(raw);
        const message = key ? t(key) : friendlyMessage(err, t("registrationFailed"));
        return {
            success: false,
            message,
            values: err instanceof Error && typeof err.cause === "string"
                ? { ...formFields, [err.cause]: undefined }
                : formFields,
        };
    }

    redirect("/dashboard");
}

export async function signIn(state: FormState, formData: FormData): Promise<FormState> {
    const t = await getTranslations("auth.errors");

    const formFields = {
        userName: formData.get(FormFieldsKeysEntity.signInGroup.USERNAME)?.toString() ?? "",
        password: formData.get(FormFieldsKeysEntity.signInGroup.PASSWORD)?.toString() ?? "",
    };

    // Metered before any validation, ban check or argon2 verify, and regardless of
    // outcome: a successful attempt must consume budget too, otherwise an attacker
    // with one working account could enumerate the rest at will.
    if (!(await allowAuthAttempt("signIn", SIGN_IN_RATE_LIMIT, SIGN_IN_RATE_WINDOW_MS, formFields.userName))) {
        return {
            success: false,
            message: t("tooManyAttempts"),
        };
    }

    const validatedFields = SignInFormSchema.safeParse(formFields);

    if (!validatedFields.success) {
        return {
            message: t("checkInputs"),
            success: false,
            errors: validatedFields.error.flatten().fieldErrors,
        };
    }

    try {
        const authService = new AuthService();
        const { sessionUser } = await authService.signIn(validatedFields.data);

        const session = await getSession();
        session.isLoggedIn = true;
        session.user = sessionUser;
        await session.save();
    } catch (err) {
        logError("actions/auth.signIn", err, { userName: formFields.userName });
        const raw = err instanceof Error ? err.message : "";
        const key = localizeAuthError(raw);
        const message = key ? t(key) : friendlyMessage(err, t("signInFailed"));
        return {
            success: false,
            message,
        };
    }

    redirect("/dashboard");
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
