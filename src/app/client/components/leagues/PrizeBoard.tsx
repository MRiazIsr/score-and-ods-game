"use client";

import { useTranslations } from "next-intl";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import type { PrizeView } from "@/app/server/services/prizes";
import { Candy, Cup } from "./PrizeMarks";

/** The running prizes of a league and who is on their places now. The same on the site and in the mini app. */
export function PrizeBoard({ periods }: { periods: PrizeView }) {
    const t = useTranslations("prizes");

    const title = ({ kind, tournament, from, to }: PrizeView[number]) => {
        if (kind === "SEASON") return t("season", { tournament: TOURNAMENTS[tournament!].name });
        if (kind === "WEEK") return t("week", { to: to! });
        return t("dates", { from: from!, to: to! });
    };

    return (
        <div className="grid gap-3">
            {periods.length === 0 && <p className="tg-plate text-ink2" style={{ fontSize: 14 }}>{t("none")}</p>}
            {periods.map((period) => (
                <section key={period.id} className="card p-4">
                    <h3 className="font-display" style={{ fontSize: 16, fontWeight: 700 }}>{title(period)}</h3>
                    <ul className="mt-2 grid gap-3">
                        {period.prizes.map(({ prize, holders, more }) => {
                            const bottom = "fromBottom" in prize;
                            const place = bottom ? t("fromBottom", { n: prize.fromBottom })
                                : prize.from === prize.to ? t("place", { from: prize.from })
                                : t("places", { from: prize.from, to: prize.to });
                            return (
                                <li key={place} className="flex gap-3" style={{ fontSize: 15, lineHeight: 1.45, overflowWrap: "anywhere" }}>
                                    {/* The marks the winners will get: a cup only for places 1 to 3. */}
                                    <span aria-hidden={!bottom} className="flex w-6 flex-shrink-0 justify-center pt-0.5">
                                        {bottom ? <Candy label={t("candy")} />
                                            : prize.from <= 3 && <Cup place={prize.from as 1 | 2 | 3} label={place} />}
                                    </span>
                                    <span className="min-w-0">
                                        <span className="text-ink2" style={{ fontSize: 13, fontWeight: 700 }}>{place}</span>
                                        <span className="block font-bold">{prize.text}</span>
                                        <span className="block text-ink2" style={{ fontSize: 13 }}>
                                            {/* each name isolated, so that one written right to left does not reorder the list */}
                                            {holders.length === 0 ? t("nobody") : t("now", { names: holders.map((name) => `\u2068${name}\u2069`).join(", ") })}
                                            {more > 0 && ` ${t("more", { count: more })}`}
                                        </span>
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
            <p className="tg-plate text-ink2" style={{ fontSize: 13, lineHeight: 1.5 }}>{t("who")}</p>
        </div>
    );
}
