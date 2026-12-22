"use client";

import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { Input } from "@/app/client/components/ui/Input";
import { PasswordInput } from "@/app/client/components/ui/PasswordInput";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { SocialAuthBlock } from "@/app/client/components/ui/SocialAuthBlock";
import Link from "next/link";
import Form from "next/form";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { signIn } from "@/app/actions/auth";
import { NEXT_PARAM, withNext } from "@/app/lib/auth/nextPath";
import { useNextPath } from "@/app/client/lib/useNextPath";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";

const OAUTH_ERROR_KEYS: Record<string, string> = {
    oauth_not_configured: "notConfigured",
    oauth_state_mismatch: "stateMismatch",
    oauth_email_unverified: "emailUnverified",
    oauth_failed: "failed",
};

export default function LoginForm() {
    const t = useTranslations("auth.login");
    const tSocial = useTranslations("auth.social");
    const tErrors = useTranslations("auth.errors");
    const [state, action, pending] = useActionState(signIn, undefined);

    const next = useNextPath();
    const searchParams = useSearchParams();
    const errorParam = searchParams.get("error");
    const oauthErrorKey = errorParam ? OAUTH_ERROR_KEYS[errorParam] : null;
    const oauthErrorMessage = oauthErrorKey ? tSocial(oauthErrorKey) : null;

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={t("sub")}
            footer={
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2" style={{ fontSize: 12 }}>
                    <Link
                        href="/forgot-password"
                        className="text-ink2 hover:text-ink"
                        style={{ fontWeight: 500 }}
                    >
                        {t("forgotPassword")}
                    </Link>
                    <span className="text-ink2">
                        {t("newHere")}{" "}
                        <Link href={withNext("/signup", next)} style={{ color: "var(--brand-ink)", fontWeight: 700 }}>
                            {t("createAccount")}
                        </Link>
                    </span>
                </div>
            }
        >
            {/*
              * Longer than the 5s default: these are instructions to act on ("try again"), not status chatter. Dismissible.
              */}
            {oauthErrorMessage && (
                <ErrorNotification title={tErrors("title")} error={oauthErrorMessage} duration={15000} />
            )}

            {state?.success === false && state?.message && (
                <ErrorNotification title={tErrors("title")} error={state.message} trigger={state} />
            )}

            <SocialAuthBlock />

            <Form action={action}>
                <input type="hidden" name={NEXT_PARAM} value={next} />
                <Input
                    name={FormFieldsKeysEntity.signInGroup.IDENTIFIER}
                    id="identifier"
                    type="text"
                    label={t("fields.identifier")}
                    placeHolder={t("fields.identifierPlaceholder")}
                    value={state?.values?.identifier}
                    autoComplete="username"
                    required
                    error={state?.errors?.identifier}
                />

                <PasswordInput
                    label={t("fields.password")}
                    autoComplete="current-password"
                    error={state?.errors?.password}
                />

                <SubmitButton buttonText={t("submit")} pending={pending} />
            </Form>
        </AuthShell>
    );
}
