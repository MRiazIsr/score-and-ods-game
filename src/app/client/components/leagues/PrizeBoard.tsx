"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { pictureUrl } from "@/app/lib/leaguePictures";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import type { PrizeView } from "@/app/server/services/prizes";
import { Candy, Cup } from "./PrizeMarks";

/** The prizes of a league: what the viewer has won, the running ones and the last winners. The same on the site and in the mini app. */
export function PrizeBoard({ view: { periods, winners, won, note } }: { view: PrizeView }) {
    const t = useTranslations("prizes");

    const title = ({ kind, tournament, from, to }: PrizeView["periods"][number]) => {
        if (kind === "SEASON") return t("season", { tournament: TOURNAMENTS[tournament!].name });
        if (kind === "WEEK") return t("week", { to: to! });
        return t("dates", { from: from!, to: to! });
    };
    const ended = ({ tournament, days }: { tournament: keyof typeof TOURNAMENTS | null; days: string | null }) =>
        days ?? t("season", { tournament: TOURNAMENTS[tournament!].name });
    const mark = (place: number, fromBottom: boolean, label: string) =>
        fromBottom ? <Candy label={t("candy")} /> : place <= 3 && <Cup place={place as 1 | 2 | 3} label={label} />;

    return (
        <div className="grid gap-3">
            {won.length > 0 && (
                <section className="card bg-brand-soft p-4" style={{ fontSize: 15, lineHeight: 1.45, overflowWrap: "anywhere" }}>
                    <h3 className="font-display text-brand" style={{ fontSize: 16, fontWeight: 700 }}>{t("won")}</h3>
                    <ul className="mt-2 grid gap-1">
                        {won.map((award) => (
                            <li key={award.id}><b>{award.prize}</b> <span className="text-ink2" style={{ fontSize: 13 }}>· {ended(award)}</span></li>
                        ))}
                    </ul>
                    {note && <p className="mt-2"><span className="text-ink2" style={{ fontSize: 13 }}>{t("howTo")}: </span>{note}</p>}
                </section>
            )}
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
                                    <span aria-hidden={!bottom} className="flex w-6 shrink-0 justify-center pt-0.5">
                                        {bottom ? <Candy label={t("candy")} />
                                            : prize.from <= 3 && <Cup place={prize.from as 1 | 2 | 3} label={place} />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="text-ink2" style={{ fontSize: 13, fontWeight: 700 }}>{place}</span>
                                        <span className="block font-bold">{prize.text}</span>
                                        {prize.picture && (
                                            <span className="relative my-2 block h-40">
                                                <Image src={pictureUrl(prize.picture)!} alt="" fill unoptimized style={{ objectFit: "contain", objectPosition: "left" }} />
                                            </span>
                                        )}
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
            {winners.map((group) => (
                <section key={group.key} className="card p-4">
                    <h3 className="font-display" style={{ fontSize: 16, fontWeight: 700 }}>{t("winners", { period: ended(group) })}</h3>
                    <ul className="mt-2 grid gap-2">
                        {group.list.map((w) => (
                            <li key={`${w.place} ${w.fromBottom}`} className={`flex gap-3 ${w.mine ? "font-bold text-brand" : ""}`} style={{ fontSize: 15, lineHeight: 1.45, overflowWrap: "anywhere" }}>
                                <span className="flex w-6 shrink-0 justify-center pt-0.5">
                                    {mark(w.place, w.fromBottom, t("place", { from: w.place })) || <span className="text-ink2 font-display" style={{ fontSize: 14 }}>{w.place}</span>}
                                </span>
                                <span className="min-w-0"><bdi>{w.name}</bdi> <span className="text-ink2 font-normal">— {w.prize}</span></span>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
            <p className="tg-plate text-ink2" style={{ fontSize: 13, lineHeight: 1.5 }}>{t("who")}</p>
        </div>
    );
}
