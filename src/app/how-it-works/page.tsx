import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/app/actions/auth";
import { AppFrame } from "@/app/(protected)/AppFrame";
import { PublicBar } from "@/app/client/components/stadium/LegalPage";
import { ScoringTiles } from "@/app/client/components/stadium/ScoringTiles";
import { ButtonLink } from "@/app/client/components/ui/Button";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { pageTitle } from "@/app/lib/pageTitle";
import { MAX_MEMBERS } from "@/app/server/db/repositories/privateLeagueRepository";
import { telegramConfig } from "@/app/server/modules/telegram/config";

export const generateMetadata = pageTitle("guide.title");

/** For players and for the owners of leagues. Open without an account: people send the link to each other. */
export default async function HowItWorksPage() {
    const [t, session] = await Promise.all([getTranslations(), getSession()]);
    const player = session.isLoggedIn && !session.needsUsername ? session.user : null;
    const sections = ["play", "bets", "league", ...(telegramConfig() ? ["telegram" as const] : [])] as const;

    const more = {
        play: (
            <>
                <ScoringTiles />
                <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{t("guide.play.note")}</p>
                <ButtonLink href={player ? "/dashboard" : "/signup"} className="justify-self-start">{t("cta.predictNow")}</ButtonLink>
            </>
        ),
        bets: null,
        league: <ButtonLink href="/league/new" variant="brand" className="justify-self-start">{t("cta.createLeague")}</ButtonLink>,
        telegram: (
            <>
                <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{t("guide.telegram.note")}</p>
                <ButtonLink href="/leagues" variant="brand" className="justify-self-start">{t("guide.telegram.leagues")}</ButtonLink>
            </>
        ),
    };

    const page = (
        <div className="mx-auto grid w-full max-w-[720px] gap-10 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <div>
                <PageHead title={t("guide.title")} text={t("guide.intro")} />
                <nav aria-label={t("guide.contents")} className="mt-4 flex flex-wrap gap-2">
                    {sections.map((id) => (
                        <a key={id} href={`#${id}`} className="btn btn-outline btn-sm">{t(`guide.${id}.heading`)}</a>
                    ))}
                </nav>
            </div>
            {sections.map((id) => (
                <section key={id} id={id} aria-labelledby={`${id}-heading`} className="grid scroll-mt-20 gap-4">
                    <div>
                        <h2 id={`${id}-heading`} className="font-display" style={{ fontSize: 24, fontWeight: 700, letterSpacing: -0.5 }}>
                            {t(`guide.${id}.heading`)}
                        </h2>
                        <p className="text-ink2" style={{ fontSize: 15, lineHeight: 1.5, marginTop: 6 }}>{t(`guide.${id}.text`)}</p>
                    </div>
                    <Steps numbered={id !== "bets"}>
                        {Object.keys(t.raw(`guide.${id}.steps`)).map((step) => t(`guide.${id}.steps.${step}` as "guide.play.steps.1", { max: MAX_MEMBERS }))}
                    </Steps>
                    {more[id]}
                </section>
            ))}
        </div>
    );

    if (player) return <AppFrame user={player}>{page}</AppFrame>;
    return (
        <main className="min-h-screen">
            <div className="mx-auto max-w-[720px] px-4 pt-6 sm:px-6"><PublicBar /></div>
            {page}
        </main>
    );
}

function Steps({ numbered, children }: { numbered: boolean; children: ReactNode[] }) {
    const List = numbered ? "ol" : "ul";
    return (
        <List className="card px-4 py-1">
            {children.map((text, i) => (
                <li key={i} className="flex gap-3" style={{ padding: "12px 0", borderTop: i ? "1px solid var(--line-soft)" : "none", fontSize: 15, lineHeight: 1.5 }}>
                    {numbered && (
                        <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display"
                            style={{ background: "var(--brand-soft)", color: "var(--brand)", fontSize: 13, fontWeight: 700 }}
                        >
                            {i + 1}
                        </span>
                    )}
                    <span>{text}</span>
                </li>
            ))}
        </List>
    );
}
