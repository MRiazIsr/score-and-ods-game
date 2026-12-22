"use client";

import Form from "next/form";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { resetPassword } from "@/app/actions/auth";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { PasswordInput } from "@/app/client/components/ui/PasswordInput";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";

/** `token` is null when the link does not work any more. */
export default function ResetPasswordForm({ token }: { token: string | null }) {
    const t = useTranslations("auth.reset");
    const tErrors = useTranslations("auth.errors");
    const [state, action, pending] = useActionState(resetPassword, undefined);

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={token ? t("sub") : t("expired")}
            footer={
                <div className="text-ink2" style={{ fontSize: 12, textAlign: "center" }}>
                    <Link href="/forgot-password" style={{ color: "var(--brand-ink)", fontWeight: 700 }}>
                        {t("requestNew")}
                    </Link>
                </div>
            }
        >
            {state?.success === false && state?.message && (
                <ErrorNotification title={tErrors("title")} error={state.message} trigger={state} duration={15000} />
            )}

            {token && (
                <Form action={action}>
                    <input type="hidden" name={FormFieldsKeysEntity.resetGroup.TOKEN} value={token} />
                    <PasswordInput
                        label={t("password")}
                        autoComplete="new-password"
                        hint={t("passwordHint")}
                        error={state?.errors?.password}
                    />
                    <SubmitButton buttonText={t("submit")} pending={pending} />
                </Form>
            )}
        </AuthShell>
    );
}
