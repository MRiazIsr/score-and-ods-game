"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/app/actions/auth";
import { allowAuthAttempt } from "@/app/lib/auth/attempts";
import { SignUpFormSchema } from "@/app/lib/auth/definitions";
import { createResetToken } from "@/app/lib/auth/resetToken";
import { logError } from "@/app/lib/errors";
import { isMailConfigured, sendMail } from "@/app/lib/mail";
import { publicOrigin } from "@/app/lib/oauth/url";
import { consumeRateLimit } from "@/app/lib/rateLimit";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { AuthService } from "@/app/server/services/auth/AuthService";

const WINDOW_MS = 600_000;
const REQUESTS_PER_IP = 5;
const RESETS_PER_IP = 10;
/** Nobody's inbox can be flooded, however many addresses the requests come from. */
const LETTERS_PER_EMAIL = 3;
const LETTERS_WINDOW_MS = 3_600_000;

export type ForgotState = { sentTo?: string; error?: string } | undefined;
export type ResetState = { error?: string; fieldError?: string; expired?: boolean } | undefined;

async function sendResetLetter(email: string, t: (key: string, values?: Record<string, string>) => string) {
    const user = await userRepository.findByEmail(email);
    if (!user?.email || user.isBanned) return;
    if (!consumeRateLimit(`mail:reset:${email}`, LETTERS_PER_EMAIL, LETTERS_WINDOW_MS).allowed) return;

    const link = `${publicOrigin()}/reset-password?token=${createResetToken(user)}`;
    // usernames are limited to [a-z0-9_], so they need no HTML escaping
    const intro = t("intro", { userName: user.username });
    await sendMail({
        to: user.email,
        subject: t("subject"),
        text: `${intro}\n\n${link}\n\n${t("expires")}\n${t("ignore")}`,
        html: `<div style="font:16px/1.5 Arial,sans-serif;color:#0b0f0b;max-width:480px">
<p>${intro}</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#1e3a8a;color:#ffffff;border-radius:6px;font-weight:bold;text-decoration:none">${t("button")}</a></p>
<p>${t("expires")}</p>
<p style="color:#555">${t("ignore")}</p>
</div>`,
    });
}

/** The answer is the same whether or not the address is registered, and comes before the lookup. */
export async function requestPasswordReset(_: ForgotState, formData: FormData): Promise<ForgotState> {
    const t = await getTranslations("auth.forgot");
    const tErrors = await getTranslations("auth.errors");
    if (!isMailConfigured()) return { error: t("unavailable") };

    const input = formData.get("email")?.toString() ?? "";
    if (!(await allowAuthAttempt("forgot", REQUESTS_PER_IP, WINDOW_MS, input))) {
        return { error: tErrors("tooManyAttempts") };
    }
    const parsed = SignUpFormSchema.shape.email.safeParse(input);
    if (!parsed.success) return { error: t("invalidEmail") };

    const tMail = await getTranslations("auth.resetMail");
    after(async () => {
        try {
            await sendResetLetter(parsed.data, tMail);
        } catch (err) {
            logError("actions/password.sendResetLetter", err);
        }
    });
    return { sentTo: parsed.data };
}

export async function resetPassword(_: ResetState, formData: FormData): Promise<ResetState> {
    const t = await getTranslations("auth.reset");
    const token = formData.get("token")?.toString() ?? "";
    if (!(await allowAuthAttempt("reset", RESETS_PER_IP, WINDOW_MS, token))) {
        const tErrors = await getTranslations("auth.errors");
        return { error: tErrors("tooManyAttempts") };
    }
    const password = SignUpFormSchema.shape.password.safeParse(formData.get("password")?.toString() ?? "");
    if (!password.success) return { fieldError: t("passwordRules") };

    try {
        const sessionUser = await new AuthService().resetPassword(token, password.data);
        if (!sessionUser) return { expired: true };
        const session = await getSession();
        session.isLoggedIn = true;
        session.user = sessionUser;
        await session.save();
    } catch (err) {
        logError("actions/password.resetPassword", err);
        return { error: t("failed") };
    }
    redirect("/dashboard");
}
