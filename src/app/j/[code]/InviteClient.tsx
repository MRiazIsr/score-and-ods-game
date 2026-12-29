"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { joinLeague, type LeagueActionState } from "@/app/actions/leagues";
import { StrangersNotice } from "@/app/client/components/leagues/StrangersNotice";
import { LeagueBand } from "@/app/client/components/leagues/LeagueBand";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { RulePoints } from "@/app/server/modules/scoring";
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
    league: { name: string; tournaments: TournamentCode[]; avatar: string | null; banner: string | null; owner: string; members: number; channel: { title: string | null } | null; widget: boolean; rules: RulePoints } | null;
}

export default function InviteClient({ code, signedIn, loginHref, signupHref, league }: InviteClientProps) {
    const t = useTranslations("privateLeague.invite");
    const tl = useTranslations("privateLeague");
    const tGuide = useTranslations("guide");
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
            <div className="mb-[18px]">
                <LeagueBand
                    heading="h2"
                    name={league.name}
                    text={`${tl(league.channel ? "channel.playing" : "members", { count: league.members })} · ${t("owner", { name: league.owner })}`}
                    tournaments={league.tournaments}
                    avatar={league.avatar}
                    banner={league.banner}
                />
            </div>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{t("text")} {t("scoring", league.rules)}</p>
            <Link href="/how-it-works" className="inline-flex items-center underline" style={{ minHeight: 44, marginBottom: 8, fontSize: 14, fontWeight: 600 }}>
                {tGuide("title")}
            </Link>
            <StrangersNotice channel={league.channel} widget={league.widget} />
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
