"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { Segmented } from "@/app/client/components/ui/Segmented";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { isFocusLost } from "@/app/client/lib/focus";
import { pictureUrl } from "@/app/lib/leaguePictures";
import type { League } from "./picks";
import { Problem } from "./Problem";
import { TgGames } from "./TgGames";
import { TgHeader } from "./TgHeader";
import { TgPrizes } from "./TgPrizes";
import { TgPromo } from "./TgPromo";
import { TgTable } from "./TgTable";
import { useLeague } from "./useLeague";
import { useLook } from "./useLook";
import { type Telegram, useTelegram } from "./useTelegram";
import type { RulePoints } from "@/app/server/modules/scoring";

const TABS = ["games", "table", "prizes", "rules"] as const;

export function TgApp() {
    const t = useTranslations("app");
    const telegram = useTelegram();

    return (
        <main className="mx-auto max-w-xl p-4 [&_button]:min-h-11">
            {telegram === "loading" ? <Spinner />
                : telegram === "failed" ? <Problem failure="network" retry={() => location.reload()} />
                : telegram.initData ? <LeagueView telegram={telegram} />
                : <EmptyState text={t("outside")} />}
        </main>
    );
}

function LeagueView({ telegram }: { telegram: Telegram }) {
    const t = useTranslations("app");
    const { data: league, failure, load, change } = useLeague<League>(telegram, "");
    const [tab, setTab] = useState<(typeof TABS)[number]>(telegram.tab);
    const heading = useRef<HTMLHeadingElement>(null);

    const focusHeading = useCallback(() => {
        if (isFocusLost()) heading.current?.focus({ preventScroll: true });
    }, []);
    useEffect(focusHeading, [tab, focusHeading]);
    // When an error goes, "Try again" goes with it, and the focus too.
    useEffect(() => failure ? focusHeading : undefined, [failure, focusHeading]);
    const look = league?.face?.look;
    useLook(look);

    const problem = failure && <Problem failure={failure} retry={load} />;
    if (!league) return problem ?? <Spinner />;

    const { title, username } = league.channel;
    const promo = league.face?.promo;
    return (
        <div className="grid gap-4">
            {look?.picture && <div aria-hidden className="tg-backdrop fixed inset-0 -z-10" style={{ backgroundImage: `url(${pictureUrl(look.picture)})` }} />}
            <TgHeader
                title={title}
                avatar={league.face?.avatar ?? null}
                banner={pictureUrl(league.face?.banner ?? null)}
                headingRef={heading}
                subscribe={username ? () => window.Telegram?.WebApp?.openTelegramLink(`https://t.me/${username}`) : undefined}
            />
            {promo?.picture && promo.url && <TgPromo picture={promo.picture} url={promo.url} />}
            {problem}
            <Segmented ariaLabel={t("tab.label")} options={TABS.filter((id) => id !== "prizes" || league.prizes).map((id) => ({ id, label: t(`tab.${id}`) }))} value={tab} onChange={setTab} />
            {/* stays in the page: it holds the typed scores */}
            <div hidden={tab !== "games"}>
                <TgGames access={telegram} league={league} change={change} />
            </div>
            {tab === "table" && <div className="tg-table"><TgTable access={telegram} /></div>}
            {tab === "prizes" && <TgPrizes access={telegram} />}
            {tab === "rules" && <Rules points={league.rules} />}
        </div>
    );
}

export function Rules({ points }: { points: RulePoints }) {
    const t = useTranslations("app.rules");
    return (
        <div className="card grid gap-5 p-4" style={{ fontSize: 15, lineHeight: 1.5 }}>
            <section>
                <h2 className="font-display mb-2 text-lg font-bold">{t("points")}</h2>
                <ul className="grid gap-1">
                    {([["exact", points.exact], ["difference", points.goalDiff], ["outcome", points.outcome]] as const).map(([rule, earned]) => (
                        <li key={rule}><b className="font-display text-brand">+{earned}</b> {t(rule)}</li>
                    ))}
                </ul>
            </section>
            <section>
                <h2 className="font-display mb-2 text-lg font-bold">{t("regulationTitle")}</h2>
                <p>{t("regulation")}</p>
            </section>
            <section>
                <h2 className="font-display mb-2 text-lg font-bold">{t("picksTitle")}</h2>
                <p>{t("change")} {t("everywhere")}</p>
            </section>
        </div>
    );
}
