"use client";

import Form from "next/form";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { chooseUsername, signOut } from "@/app/actions/auth";
import { NEXT_PARAM } from "@/app/lib/auth/nextPath";
import { useNextPath } from "@/app/client/lib/useNextPath";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { Input } from "@/app/client/components/ui/Input";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { usernameRefusal } from "@/app/client/lib/usernameRefusal";
import { useUsernameAvailability } from "@/app/client/lib/useUsernameAvailability";
import { FormFieldsKeysEntity } from "@/app/server/entities/FormFieldsKeysEntity";

export default function WelcomeForm({ suggestion, currentUsername }: { suggestion: string; currentUsername: string }) {
    const t = useTranslations("auth.welcome");
    const tValidation = useTranslations("auth.validation");
    const tErrors = useTranslations("auth.errors");
    const [state, action, pending] = useActionState(chooseUsername, undefined);
    const next = useNextPath();
    const [username, setUsername] = useState(suggestion);
    const availability = useUsernameAvailability(username, currentUsername);

    const verdict = (() => {
        const refusal = usernameRefusal(state, username);
        if (refusal) return { error: refusal };
        if (availability === "checking") return { validating: true };
        if (availability === "format") return { error: tValidation("usernameFormat") };
        if (availability === "taken") return { error: tValidation("usernameTaken") };
        if (availability === "available") return { success: tValidation("usernameAvailable") };
        return {};
    })();

    return (
        <AuthShell
            eyebrow={t("eyebrow")}
            headline={{ blue: t("headlineBlue"), italic: t("headlineItalic") }}
            sub={t("sub")}
            footer={
                <form action={signOut} className="text-ink2" style={{ fontSize: 12, textAlign: "center" }}>
                    {t("wrongAccount")}{" "}
                    <button type="submit" style={{ color: "var(--brand-ink)", fontWeight: 700 }}>
                        {t("signOut")}
                    </button>
                </form>
            }
        >
            {state?.success === false && state?.message && (
                <ErrorNotification title={tErrors("title")} error={state.message} trigger={state} />
            )}

            <Form action={action}>
                <input type="hidden" name={NEXT_PARAM} value={next} />
                <Input
                    name={FormFieldsKeysEntity.usernameGroup.USERNAME}
                    id="userName"
                    type="text"
                    label={t("username")}
                    placeHolder="mark"
                    value={state?.values?.userName ?? suggestion}
                    autoComplete="username"
                    required
                    onChange={(e) => setUsername(e.target.value)}
                    {...verdict}
                />
                <SubmitButton buttonText={t("submit")} pending={pending} />
            </Form>
        </AuthShell>
    );
}
