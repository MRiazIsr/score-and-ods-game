"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { SectionHead } from "./SectionHead";
import { ButtonLink } from "@/app/client/components/ui/Button";

export interface FriendLeague {
    id: string;
    name: string;
    competition: string;
    members: number;
}

/** The player's private leagues and the way to a new one. `channels`: also the way to the leagues of Telegram channels. */
export function LeaguesSidebar({ leagues, channels }: { leagues: FriendLeague[]; channels: boolean }) {
    const t = useTranslations();
    return (
        <section>
            <SectionHead title={t("sidebar.friendLeagues")} />
            <div className="card px-4 pb-4 pt-2">
            {leagues.length === 0 ? (
                <p style={{ fontSize: 14, lineHeight: 1.5, color: "var(--ink2)", marginTop: 8 }}>
                    {t("sidebar.friendLeaguesText")}
                </p>
            ) : (
                <ul>
                    {leagues.map((l, i) => (
                        <li key={l.id} style={{ borderTop: i ? "1px solid var(--line-soft)" : "none" }}>
                            <Link
                                href={`/league/${l.id}`}
                                className="flex items-center justify-between gap-3 hover:text-ink2"
                                style={{ padding: "10px 0" }}
                            >
                                <span style={{ minWidth: 0 }}>
                                    <span className="block" style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{l.name}</span>
                                    <span className="block text-ink2" style={{ fontSize: 13, marginTop: 2 }}>
                                        {l.competition} · {t("privateLeague.members", { count: l.members })}
                                    </span>
                                </span>
                                <span aria-hidden style={{ color: "var(--brand)" }}>→</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
            <ButtonLink href="/league/new" variant={leagues.length ? "outline" : "brand"} className="mt-3 w-full">
                {t("privateLeague.create")}
            </ButtonLink>
            </div>
            {channels && (
                <Link href="/channels" className="tap mt-3 inline-block text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                    {t("channels.title")} →
                </Link>
            )}
        </section>
    );
}
