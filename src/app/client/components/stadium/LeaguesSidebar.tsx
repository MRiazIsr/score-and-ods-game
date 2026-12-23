"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export interface FriendLeague {
    id: string;
    name: string;
    competition: string;
    members: number;
}

/** The player's private leagues and the way to a new one. */
export function LeaguesSidebar({ leagues }: { leagues: FriendLeague[] }) {
    const t = useTranslations();
    return (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: 16 }}>
            <h2 className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>
                {t("sidebar.friendLeagues")}
            </h2>
            {leagues.length === 0 ? (
                <p style={{ fontSize: 14, lineHeight: 1.5, color: "var(--ink2)", marginTop: 8 }}>
                    {t("sidebar.friendLeaguesText")}
                </p>
            ) : (
                <ul style={{ marginTop: 6 }}>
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
            <Link
                href="/league/new"
                className="flex items-center justify-center"
                style={{
                    marginTop: 12,
                    minHeight: 44,
                    padding: "10px 16px",
                    fontSize: 14,
                    fontWeight: 700,
                    borderRadius: 6,
                    background: leagues.length ? "transparent" : "var(--brand-fill)",
                    color: leagues.length ? "var(--brand)" : "var(--on-fill)",
                    border: `1.5px solid ${leagues.length ? "var(--line)" : "var(--brand-fill)"}`,
                }}
            >
                {t("privateLeague.create")}
            </Link>
        </div>
    );
}
