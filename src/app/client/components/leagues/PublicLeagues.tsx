"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { joinPublicLeague } from "@/app/actions/leagues";
import type { FriendLeague } from "@/app/client/components/stadium/LeaguesSidebar";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { Button } from "@/app/client/components/ui/Button";
import { StrangersNotice } from "./StrangersNotice";
import { LeagueAvatar } from "./LeagueBand";
import { TournamentLabels } from "./TournamentLabels";

export type PublicLeague = FriendLeague & { owner: string; widget: boolean };

/** Leagues anyone can join without a link. */
export function PublicLeagues({ leagues }: { leagues: PublicLeague[] }) {
    const t = useTranslations("privateLeague");
    if (leagues.length === 0) return null;
    return (
        <section>
            <SectionHead title={t("publicHeading")} />
            <ul className="card px-4 py-1">
                {leagues.map((l, i) => (
                    <li key={l.id} style={{ borderTop: i ? "1px solid var(--line-soft)" : "none" }}>
                        <PublicLeagueRow league={l} />
                    </li>
                ))}
            </ul>
        </section>
    );
}

function PublicLeagueRow({ league }: { league: PublicLeague }) {
    const t = useTranslations("privateLeague");
    const [error, setError] = useState<string>();
    const [pending, start] = useTransition();
    const join = () =>
        start(async () => {
            const result = await joinPublicLeague(league.id); // a success leaves the page
            setError(result?.message);
        });
    return (
        <div style={{ padding: "10px 0" }}>
            <div className="flex items-center gap-3">
                <LeagueAvatar name={league.name} picture={league.avatar} className="h-10 w-10 text-[14px]" />
                <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{league.name}</p>
                    <p className="text-ink2" style={{ fontSize: 13, margin: "2px 0 6px", overflowWrap: "anywhere" }}>
                        {t(league.channel ? "channel.playing" : "members", { count: league.members })} · @{league.owner}
                    </p>
                    <StrangersNotice channel={league.channel} widget={league.widget} />
                    <TournamentLabels codes={league.tournaments} />
                </div>
                <Button size="sm" variant="brand" onClick={join} pending={pending} aria-label={t("joinName", { name: league.name })}>
                    {t("join")}
                </Button>
            </div>
            <p role="alert" style={{ fontSize: 13, color: "var(--loss-ink)", marginTop: error ? 6 : 0 }}>{error}</p>
        </div>
    );
}
