"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Segmented } from "@/app/client/components/ui/Segmented";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { pictureUrl } from "@/app/lib/leaguePictures";
import { currentTheme, onThemeChange, type Theme } from "@/app/lib/theme";
import type { League } from "@/app/tg/picks";
import { Problem } from "@/app/tg/Problem";
import { Rules } from "@/app/tg/TgApp";
import { TgGames } from "@/app/tg/TgGames";
import { TgHeader } from "@/app/tg/TgHeader";
import { TgPrizes } from "@/app/tg/TgPrizes";
import { TgTable } from "@/app/tg/TgTable";
import { useLeague } from "@/app/tg/useLeague";
import { useLook } from "@/app/tg/useLook";
import { type Host, useFrameHeight, useHost } from "../../useHost";
import { EmailForm } from "./EmailForm";
import { useNewPlayer } from "./useNewPlayer";

const TABS = ["games", "table", "prizes", "rules"] as const;

/** Light without a look of the league, whatever the visitor's system prefers: most websites are light. */
function useLightTheme() {
    useEffect(() => {
        const apply = () => {
            const wanted = (document.documentElement.dataset.look as Theme | undefined) ?? "light";
            if (currentTheme() !== wanted) document.documentElement.dataset.theme = wanted;
        };
        apply();
        return onThemeChange(apply);
    }, []);
}

export function WidgetApp({ api }: { api: string }) {
    const host = useHost();
    const content = useRef<HTMLElement>(null);
    useFrameHeight(content);
    useLightTheme();

    return (
        <main ref={content} className="mx-auto max-w-xl p-4 [&_button]:min-h-11">
            {host ? <LeagueView api={api} host={host} /> : <Spinner />}
            <p className="mt-4 text-center" style={{ fontSize: 13 }}>
                <a href="/" target="_blank" rel="noopener" className="tg-plate tap text-ink2 hover:text-ink" style={{ fontWeight: 600 }}>Pick The Score</a>
            </p>
        </main>
    );
}

function LeagueView({ api, host }: { api: string; host: Host }) {
    const t = useTranslations("app");
    const access = useMemo(() => ({ api, key: host.key }), [api, host]);
    const { data: league, failure, load, change } = useLeague<League & { email: boolean }>(access, "");
    const [tab, setTab] = useState<(typeof TABS)[number]>("games");
    const newPlayer = useNewPlayer({ prizes: !!league?.prizes, keep: host.keep });
    const look = league?.face?.look;
    useLook(look);

    const problem = failure && <Problem failure={failure} retry={load} />;
    if (!league) return problem ?? <Spinner />;

    return (
        <div className="grid gap-4">
            {look?.picture && <div aria-hidden className="tg-backdrop fixed inset-0 -z-10" style={{ backgroundImage: `url(${pictureUrl(look.picture)})` }} />}
            <TgHeader title={league.channel.title} avatar={league.face?.avatar ?? null} banner={pictureUrl(league.face?.banner ?? null)} />
            {problem}
            <Segmented ariaLabel={t("tab.label")} options={TABS.filter((id) => id !== "prizes" || league.prizes).map((id) => ({ id, label: t(`tab.${id}`) }))} value={tab} onChange={setTab} />
            {/* stays in the page: it holds the typed scores */}
            <div hidden={tab !== "games"}>
                <TgGames
                    access={access}
                    league={league}
                    change={(update) => change((old) => {
                        const changed = update(old);
                        return { ...changed, email: old.email || (changed.joined && newPlayer.hasEmail) };
                    })}
                    widget={newPlayer}
                />
            </div>
            {tab === "table" && <div className="tg-table"><TgTable access={access} /></div>}
            {tab === "prizes" && (
                <>
                    <EmailForm access={access} joined={league.joined} saved={league.email} onSaved={() => change((old) => ({ ...old, email: true }))} />
                    <TgPrizes access={access} />
                </>
            )}
            {tab === "rules" && <Rules points={league.rules} />}
        </div>
    );
}
