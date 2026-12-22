"use client";

import Form from "next/form";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { resetPassword } from "@/app/actions/password";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { PasswordInput } from "@/app/client/components/ui/PasswordInput";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";

export function ResetPasswordForm({ token, userName }: { token: string | null; userName: string }) {
    const t = useTranslations("auth.reset");
    const [state, action, pending] = useActionState(resetPassword, undefined);

    if (!token || state?.expired) {
        return (
            <AuthShell
                eyebrow={t("eyebrow")}
                headline={{ blue: t("expiredBlue"), italic: t("expiredItalic") }}
                sub={t("expiredText")}
            >
                <Link
                    href="/forgot-password"
                    className="flex min-h-[48px] items-center justify-center"
                    style={{ background: "var(--brand-ink)", color: "var(--on-fill)", borderRadius: 6, fontSize: 14, fontWeight: 700 }}
                >
                    {t("requestNew")}
                </Link>
            </AuthShell>
        );
    }

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={t("sub", { userName })}
        >
            {state?.error && <ErrorNotification error={state.error} trigger={state} />}
            <Form action={action}>
                <input type="hidden" name="token" value={token} />
                {/* lets a password manager update the right entry */}
                <input type="text" name="username" value={userName} autoComplete="username" readOnly hidden />
                <PasswordInput
                    label={t("password")}
                    autoComplete="new-password"
                    hint={t("passwordRules")}
                    error={state?.fieldError}
                />
                <SubmitButton buttonText={t("submit")} pending={pending} />
            </Form>
        </AuthShell>
    );
}
