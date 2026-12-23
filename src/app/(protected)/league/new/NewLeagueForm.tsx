"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { createLeague } from "@/app/actions/leagues";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { Input } from "@/app/client/components/ui/Input";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { LEAGUE_NAME_MAX } from "@/app/lib/leagueName";

export default function NewLeagueForm({ competitions }: { competitions: { id: number; name: string }[] }) {
    const t = useTranslations("privateLeague");
    const [state, formAction, pending] = useActionState(createLeague, {});

    return (
        <div className="mx-auto w-full max-w-[520px] px-4 pb-12 pt-6 md:pt-10">
            <h1 className="font-display text-[28px] sm:text-[36px]" style={{ fontWeight: 700, letterSpacing: -0.8 }}>
                {t("newHeading")}
            </h1>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, margin: "6px 0 24px" }}>{t("newText")}</p>

            <ErrorNotification error={state.message} trigger={state} />
            <form action={formAction} noValidate>
                <Input
                    id="league-name"
                    name="name"
                    type="text"
                    label={t("name")}
                    placeHolder={t("namePlaceholder")}
                    hint={t("nameHint", { max: LEAGUE_NAME_MAX })}
                    value={state.name}
                    error={state.nameError}
                    autoComplete="off"
                    required
                />
                <fieldset style={{ margin: "20px 0 24px" }}>
                    <legend className="uppercase text-ink2" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, marginBottom: 6 }}>
                        {t("competition")}
                    </legend>
                    <div className="grid gap-2">
                        {competitions.map((c, i) => (
                            <label
                                key={c.id}
                                className="flex cursor-pointer items-center gap-3"
                                style={{
                                    minHeight: 48,
                                    padding: "10px 14px",
                                    background: "var(--card)",
                                    border: "1.5px solid var(--line)",
                                    borderRadius: 6,
                                    fontSize: 15,
                                    fontWeight: 600,
                                }}
                            >
                                <input
                                    type="radio"
                                    name="competition"
                                    value={c.id}
                                    defaultChecked={i === 0}
                                    style={{ width: 18, height: 18, accentColor: "var(--brand)" }}
                                />
                                {c.name}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <SubmitButton buttonText={t("create")} pending={pending} />
            </form>
        </div>
    );
}
