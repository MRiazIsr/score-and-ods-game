"use client";

import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { Input } from "@/app/client/components/ui/Input";
import { PasswordInput } from "@/app/client/components/ui/PasswordInput";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { SocialAuthBlock } from "@/app/client/components/ui/SocialAuthBlock";
import Link from "next/link";
import Form from "next/form";
import { useActionState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { signUp } from "@/app/actions/auth";
import { NEXT_PARAM, withNext } from "@/app/lib/auth/nextPath";
import { useNextPath } from "@/app/client/lib/useNextPath";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";

/** Opens in a new tab, so the half-filled form is not lost. */
const legalLink = (href: string) =>
    function LegalLink(text: ReactNode) {
        return (
            <a href={href} target="_blank" rel="noopener" style={{ textDecoration: "underline" }}>
                {text}
            </a>
        );
    };

export default function SignUpPage() {
    const t = useTranslations("auth.signup");
    const tErrors = useTranslations("auth.errors");
    const [state, action, pending] = useActionState(signUp, undefined);
    const next = useNextPath();

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={t("sub")}
            footer={
                <div className="text-ink2" style={{ fontSize: 12, textAlign: "center" }}>
                    {t("haveAccount")}{" "}
                    <Link href={withNext("/login", next)} style={{ color: "var(--brand-ink)", fontWeight: 700 }}>
                        {t("signIn")}
                    </Link>
                </div>
            }
        >
            {state?.success === false && state?.message && (
                <ErrorNotification title={tErrors("title")} error={state.message} trigger={state} />
            )}

            <SocialAuthBlock />

            <Form action={action}>
                <input type="hidden" name={NEXT_PARAM} value={next} />
                <Input
                    name={FormFieldsKeysEntity.signUpGroup.EMAIL}
                    id="email"
                    type="email"
                    label={t("fields.email")}
                    placeHolder={t("fields.emailPlaceholder")}
                    value={state?.values?.email}
                    autoComplete="email"
                    required
                    hint={t("fields.emailHint")}
                    error={state?.errors?.email}
                />

                <PasswordInput
                    label={t("fields.password")}
                    autoComplete="new-password"
                    error={state?.errors?.password}
                    hint={t("fields.passwordHint")}
                />

                <SubmitButton buttonText={t("submit")} pending={pending} />

                <p className="text-ink2" style={{ fontSize: 12, lineHeight: 1.4, marginTop: 12, textAlign: "center" }}>
                    {t.rich("legal", { terms: legalLink("/terms"), privacy: legalLink("/privacy") })}
                </p>
            </Form>
        </AuthShell>
    );
}
