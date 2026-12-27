"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createLeague } from "@/app/actions/leagues";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { PublicPicker } from "@/app/client/components/leagues/PublicPicker";
import { TournamentPicker } from "@/app/client/components/leagues/TournamentPicker";
import { ButtonLink } from "@/app/client/components/ui/Button";
import { Input } from "@/app/client/components/ui/Input";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { LEAGUE_NAME_MAX } from "@/app/lib/leagueName";

/** `channels`: the leagues of Telegram channels are switched on. */
export default function NewLeagueForm({ channels }: { channels: boolean }) {
    const t = useTranslations("privateLeague");
    const tChannels = useTranslations("channels");
    const tGuide = useTranslations("guide");
    const [state, formAction, pending] = useActionState(createLeague, {});

    return (
        <div className="mx-auto w-full max-w-[520px] px-4 pb-12 pt-6 md:pt-10">
            <h1 className="font-display text-[28px] sm:text-[36px]" style={{ fontWeight: 700, letterSpacing: -0.8 }}>
                {t("newHeading")}
            </h1>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginTop: 6 }}>{t("newText")}</p>
            <Link href="/how-it-works#league" className="inline-flex items-center underline" style={{ minHeight: 44, marginBottom: 12, fontSize: 14, fontWeight: 600 }}>
                {tGuide("league.link")}
            </Link>
            {channels && <div className="mb-6"><ButtonLink href="/channels" variant="outline" size="sm">{tChannels("title")}</ButtonLink></div>}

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
                <div className="grid gap-4" style={{ margin: "20px 0 24px" }}>
                    {/* React empties the form after an answer: the key brings back what was ticked. */}
                    <TournamentPicker key={state.tournaments?.join()} ticked={state.tournaments ?? ["PL"]} />
                    <PublicPicker key={`public-${state.isPublic}`} ticked={state.isPublic ?? false} />
                </div>
                <SubmitButton buttonText={t("create")} pending={pending} />
            </form>
        </div>
    );
}
