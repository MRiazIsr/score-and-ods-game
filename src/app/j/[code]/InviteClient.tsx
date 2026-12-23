"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { joinLeague, type LeagueActionState } from "@/app/actions/leagues";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { ButtonLink } from "@/app/client/components/ui/Button";

interface InviteClientProps {
    code: string;
    signedIn: boolean;
    loginHref: string;
    signupHref: string;
    /** null when the link does not work (any more). */
    league: { name: string; competition: string; owner: string; members: number } | null;
}

export default function InviteClient({ code, signedIn, loginHref, signupHref, league }: InviteClientProps) {
    const t = useTranslations("privateLeague.invite");
    const tl = useTranslations("privateLeague");
    const [state, join, pending] = useActionState<LeagueActionState>(() => joinLeague(code), null);

    if (!league) {
        return (
            <AuthShell eyebrow={t("eyebrow")} headline={{ blue: t("deadBlue"), italic: t("deadRed") }} sub={t("deadText")}>
                <ButtonLink
                    href={signedIn ? "/leagues" : "/"}
                    size="lg"
                    variant="brand"
                    className="w-full"
                >
                    {signedIn ? t("toLeagues") : t("toHome")}
                </ButtonLink>
            </AuthShell>
        );
    }

    return (
        <AuthShell eyebrow={t("eyebrow")} headline={{ blue: t("blue"), italic: t("red") }}>
            <div className="card mb-[18px] p-4">
                <h2 className="font-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: -0.4, overflowWrap: "anywhere" }}>
                    {league.name}
                </h2>
                <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginTop: 4 }}>
                    {league.competition} · {tl("members", { count: league.members })}
                    <br />
                    {t("owner", { name: league.owner })}
                </p>
            </div>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 18 }}>{t("text")}</p>
            {signedIn ? (
                <>
                    <ErrorNotification error={state?.message} trigger={state} />
                    <form action={join}>
                        <SubmitButton buttonText={t("join")} pending={pending} />
                    </form>
                </>
            ) : (
                <div className="grid gap-2.5">
                    <ButtonLink
                        href={signupHref}
                        size="lg"
                        className="w-full"
                    >
                        {t("signup")}
                    </ButtonLink>
                    <ButtonLink
                        href={loginHref}
                        size="lg"
                        variant="outline"
                        className="w-full"
                    >
                        {t("login")}
                    </ButtonLink>
                </div>
            )}
        </AuthShell>
    );
}
