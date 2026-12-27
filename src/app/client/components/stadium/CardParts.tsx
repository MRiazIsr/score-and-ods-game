"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChartNoAxesColumn, Pencil, Star } from "lucide-react";

// Parts that the football and the NHL match cards share.

/** The top row: what the match belongs to, as a link to its page, and its time or state. */
export function CardHead({ href, emblem, label, teams, right }: { href: string; emblem?: string; label: ReactNode; teams: string; right: ReactNode }) {
    return (
        <div
            className="flex items-center justify-between gap-2"
            style={{ padding: "0 14px", borderBottom: "1px solid var(--line-soft)", fontSize: 12, fontWeight: 700, color: "var(--ink2)" }}
        >
            <Link href={href} className="flex min-h-[44px] min-w-0 items-center gap-2 md:min-h-[36px]" style={{ color: "var(--ink2)", textDecoration: "none" }}>
                {emblem && (
                    <span className="flex shrink-0 items-center justify-center" style={{ width: 24, height: 24, background: "#FFFFFF", borderRadius: "var(--r-sm)" }}>
                        <Image src={emblem} alt="" width={20} height={20} style={{ width: 20, height: 20, objectFit: "contain" }} />
                    </span>
                )}
                <span>
                    {label}
                    <span className="sr-only">, {teams}</span>
                </span>
            </Link>
            {right}
        </div>
    );
}

/** The bottom row of every card. */
export function StatsLink({ href, teams }: { href: string; teams: string }) {
    const t = useTranslations("action");
    return (
        <Link
            href={href}
            className="focus-inset flex min-h-[44px] items-center justify-center gap-2 hover:bg-[var(--line-soft)] md:min-h-[38px]"
            style={{ borderTop: "1px solid var(--line-soft)", color: "var(--brand)", fontSize: 13, fontWeight: 700 }}
        >
            <ChartNoAxesColumn aria-hidden className="h-4 w-4" />
            {t("viewStats")}
            <span className="sr-only">, {teams}</span>
        </Link>
    );
}

/** In place of the score: the pick, or an invitation to make one on the page of the match. */
export function PickLink({ href, pick, teams }: { href: string; pick: { home: number; away: number } | null; teams: string }) {
    const t = useTranslations("action");
    return (
        <Link
            href={href}
            className="tap inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            style={{
                minWidth: 92,
                minHeight: 36,
                padding: "6px 12px",
                color: pick ? "var(--brand)" : "var(--brand-ink)",
                border: `1.5px solid ${pick ? "var(--brand)" : "var(--brand-ink)"}`,
                borderRadius: "var(--r-md)",
                fontSize: 14,
                fontWeight: 700,
            }}
        >
            {pick ? (
                <>
                    <span className="font-display" style={{ fontSize: 17 }}>{pick.home}–{pick.away}</span>
                    <Pencil aria-hidden className="h-3.5 w-3.5" />
                    <span className="sr-only">, {t("editPick")}</span>
                </>
            ) : (
                t("pick")
            )}
            <span className="sr-only">, {teams}</span>
        </Link>
    );
}

/** Above the score. After extra time or a shootout the main number is the regulation one, and the final score is below it. */
export function ScoreLabel({ regulation }: { regulation: boolean }) {
    const t = useTranslations("match");
    return <span className="block text-center" style={{ fontSize: 12, lineHeight: 1.3, color: "var(--ink2)" }}>{t(regulation ? "regulationScore" : "score")}</span>;
}

/** Of a finished match: the pick and what it earned, green with points and red without. */
export function PickResult({ pick, points }: { pick: { home: number; away: number }; points: number }) {
    const t = useTranslations("match");
    const won = points > 0;
    return (
        <div
            className="flex w-full items-center justify-between gap-3"
            style={{
                padding: "8px 10px",
                background: won ? "var(--win-soft)" : "var(--loss-soft)",
                color: won ? "var(--win-ink)" : "var(--loss-ink)",
                borderRadius: "var(--r-md)",
            }}
        >
            <span style={{ fontSize: 13, fontWeight: 600 }}>{t("yourPick", { home: pick.home, away: pick.away })}</span>
            <span className="font-display" style={{ fontSize: 14, fontWeight: 700 }}>{won ? t("predictionPoints", { pts: points }) : t("noPts")}</span>
        </div>
    );
}

/** Next to the name of a favourite team. */
export function FavoriteMark() {
    const t = useTranslations("feed");
    return (
        <>
            {" "}
            <Star aria-hidden className="inline-block h-3.5 w-3.5 align-[-2px]" fill="currentColor" style={{ color: "var(--brand)" }} />
            <span className="sr-only">{t("favorite")}</span>
        </>
    );
}
