"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { joinLeague, type LeagueActionState } from "@/app/actions/leagues";
import { AuthShell } from "@/app/client/components/stadium/AuthShell";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";

interface InviteClientProps {
    code: string;
    signedIn: boolean;
    loginHref: string;
    signupHref: string;
    /** null when the link does not work (any more). */
    league: { name: string; competition: string; owner: string; members: number } | null;
}

const linkButton: React.CSSProperties = { minHeight: 48, padding: "12px 20px", borderRadius: 6, fontSize: 14, fontWeight: 700 };

export default function InviteClient({ code, signedIn, loginHref, signupHref, league }: InviteClientProps) {
    const t = useTranslations("privateLeague.invite");
    const tl = useTranslations("privateLeague");
    const [state, join, pending] = useActionState<LeagueActionState>(() => joinLeague(code), null);

    if (!league) {
        return (
            <AuthShell eyebrow={t("eyebrow")} headline={{ blue: t("deadBlue"), italic: t("deadRed") }} sub={t("deadText")}>
                <Link
                    href={signedIn ? "/leagues" : "/"}
                    className="flex items-center justify-center"
                    style={{ ...linkButton, background: "var(--brand-fill)", color: "var(--on-fill)" }}
                >
                    {signedIn ? t("toLeagues") : t("toHome")}
                </Link>
            </AuthShell>
        );
    }

    return (
        <AuthShell eyebrow={t("eyebrow")} headline={{ blue: t("blue"), italic: t("red") }}>
            <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 18, marginBottom: 18 }}>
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
                    <Link
                        href={signupHref}
                        className="flex items-center justify-center"
                        style={{ ...linkButton, background: "var(--red-fill)", color: "var(--on-fill)" }}
                    >
                        {t("signup")}
                    </Link>
                    <Link
                        href={loginHref}
                        className="flex items-center justify-center"
                        style={{ ...linkButton, border: "1.5px solid var(--line)" }}
                    >
                        {t("login")}
                    </Link>
                </div>
            )}
        </AuthShell>
    );
}
