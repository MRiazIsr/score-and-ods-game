"use client";

import Form from "next/form";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { requestPasswordReset } from "@/app/actions/auth";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { Input } from "@/app/client/components/ui/Input";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";

export default function ForgotPasswordForm() {
    const t = useTranslations("auth.forgot");
    const [state, action, pending] = useActionState(requestPasswordReset, undefined);

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={t("sub")}
            footer={
                <div style={{ fontSize: 14, textAlign: "center" }}>
                    <Link href="/login" className="tap" style={{ color: "var(--brand-ink)", fontWeight: 700 }}>
                        {t("backToLogin")}
                    </Link>
                </div>
            }
        >
            {state?.success === false && state?.message && (
                <ErrorNotification error={state.message} trigger={state} />
            )}

            {state?.success ? (
                <p
                    role="status"
                    style={{ padding: 16, background: "var(--brand-soft)", borderRadius: "var(--r-md)", fontSize: 14, lineHeight: 1.5 }}
                >
                    {state.message}
                </p>
            ) : (
                <Form action={action}>
                    <Input
                        name={FormFieldsKeysEntity.resetGroup.EMAIL}
                        id="email"
                        type="email"
                        label={t("email")}
                        placeHolder="you@example.com"
                        value={state?.values?.email}
                        autoComplete="email"
                        required
                        error={state?.errors?.email}
                    />
                    <SubmitButton buttonText={t("submit")} pending={pending} />
                </Form>
            )}
        </AuthShell>
    );
}
