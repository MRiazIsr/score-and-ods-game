"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setPrizeHandedOver } from "@/app/actions/prizes";
import { Button } from "@/app/client/components/ui/Button";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import type { PrizeWinner } from "@/app/server/services/prizes";

/** The list "Winners" of "Manage the league": whom to give what, and what is still to be handed over. */
export function PrizeWinners({ leagueId, winners }: { leagueId: string; winners: PrizeWinner[] }) {
    const t = useTranslations("prizes");
    return (
        <section aria-labelledby="winners-heading">
            <h3 id="winners-heading" style={{ fontSize: 14, fontWeight: 700 }}>{t("settings.winners")}</h3>
            <ul>
                {winners.map((winner, i) => <Winner key={winner.id} leagueId={leagueId} winner={winner} first={i === 0} />)}
            </ul>
        </section>
    );
}

function Winner({ leagueId, winner, first }: { leagueId: string; winner: PrizeWinner; first: boolean }) {
    const t = useTranslations("prizes");
    const [pending, start] = useTransition();
    const [error, setError] = useState<string>();
    const { id, name, chat, mail, place, fromBottom, prize, kind, tournament, days, handed } = winner;
    const period = kind === "SEASON" ? t("season", { tournament: TOURNAMENTS[tournament!].name }) : days;
    const toggle = () => start(async () => setError((await setPrizeHandedOver(leagueId, id, !handed))?.message));

    return (
        <li className="flex flex-wrap items-center justify-between gap-2" style={{ padding: "8px 0", borderTop: first ? "none" : "1px solid var(--line-soft)" }}>
            <div className="min-w-0" style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: "anywhere" }}>
                <p style={{ fontWeight: 600 }}>
                    {chat ? <a href={chat} target="_blank" rel="noreferrer" className="tap text-brand underline"><bdi>{name}</bdi></a> : <bdi>{name}</bdi>}
                    {mail && <> · <a href={`mailto:${encodeURIComponent(mail).replace("%40", "@")}`} className="tap text-brand underline">{mail}</a></>}
                    {" — "}{prize}
                </p>
                <p className="text-ink2" style={{ fontSize: 13 }}>
                    {period} · {fromBottom ? t("settings.fromBottomPlace", { place }) : t("place", { from: place })}
                    {handed && ` · ${t("settings.handed", { date: handed })}`}
                </p>
                <p role="alert" style={{ fontSize: 13, color: "var(--loss-ink)" }}>{error}</p>
            </div>
            <Button size="sm" variant={handed ? "outline" : "brand"} pending={pending} onClick={toggle} aria-label={t(handed ? "settings.unmarkName" : "settings.markName", { name, prize })}>
                {t(handed ? "settings.unmark" : "settings.mark")}
            </Button>
        </li>
    );
}
