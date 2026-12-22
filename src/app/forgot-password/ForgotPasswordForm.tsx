"use client";

import Form from "next/form";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { requestPasswordReset } from "@/app/actions/password";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { Input } from "@/app/client/components/ui/Input";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";

export function ForgotPasswordForm() {
    const t = useTranslations("auth.forgot");
    const [state, action, pending] = useActionState(requestPasswordReset, undefined);

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={state?.sentTo ? undefined : t("sub")}
            footer={
                <div style={{ fontSize: 14, textAlign: "center" }}>
                    <Link href="/login" className="tap" style={{ color: "var(--brand-ink)", fontWeight: 700 }}>
                        {t("backToLogin")}
                    </Link>
                </div>
            }
        >
            {state?.sentTo ? (
                <div
                    role="status"
                    style={{ background: "var(--win-soft)", color: "var(--win-ink)", borderRadius: 8, padding: "14px 16px" }}
                >
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{t("sentTitle")}</div>
                    <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 4, overflowWrap: "anywhere" }}>
                        {t("sentText", { email: state.sentTo })}
                    </p>
                </div>
            ) : (
                <Form action={action}>
                    <Input
                        name="email"
                        id="email"
                        type="email"
                        label={t("email")}
                        placeHolder="you@example.com"
                        autoComplete="email"
                        required
                        hint={t("hint")}
                        error={state?.error}
                    />
                    <SubmitButton buttonText={t("submit")} pending={pending} />
                </Form>
            )}
        </AuthShell>
    );
}
