"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { MarkList } from "@/app/client/components/leagues/PrizeMarks";
import { initials } from "@/app/client/lib/initials";
import type { ScoreBoardData, ScoreBoardEntry } from "@/app/server/modules/competitions/types";
import type { Marks } from "@/app/server/services/prizes";

interface ScoreBoardTableProps {
    data: Pick<ScoreBoardData, "entries">;
    currentUserId?: string;
    /** Cups and candies of a league, by user id. */
    marks?: Record<string, Marks>;
    /** The choice of what the table shows, in its top. */
    controls?: ReactNode;
}

function displayName(entry: { tag: string | null; userName: string }): string {
    return entry.tag && entry.tag.length > 0 ? entry.tag : `@${entry.userName}`;
}

export function ScoreBoardTable({ data, currentUserId, marks = {}, controls }: ScoreBoardTableProps) {
    const t = useTranslations();
    const entries = data.entries || [];
    const hasEntries = entries.length > 0;

    // No medals for zero points.
    const top3: ScoreBoardEntry[] = entries.slice(0, 3).filter((e) => e.points > 0);

    const heights: Record<number, number> = { 0: 92, 1: 118, 2: 76 };
    const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
    const podiumOrder: Array<ScoreBoardEntry | undefined> = [1, 0, 2].map((idx) => top3[idx]);

    const meEntry = entries.find((e) => e.userId === currentUserId);
    const meRank = meEntry ? entries.findIndex((e) => e.userId === meEntry.userId) + 1 : undefined;

    const podium = top3.length > 0 && (
        <div
            aria-hidden // the table repeats all of it
            className="grid items-end gap-1.5 sm:gap-2.5"
            style={{ gridTemplateColumns: "1fr 1.2fr 1fr" }}
        >
            {podiumOrder.map((p, i) => {
                if (!p) return <div key={i} />;
                const actualRank = entries.findIndex((e) => e.userId === p.userId) + 1;
                const isMe = p.userId === currentUserId;
                return (
                    <div key={p.userId} style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 24, marginBottom: 6 }}>{medals[actualRank]}</div>
                        <div
                            className="font-display mx-auto"
                            style={{
                                width: 48,
                                height: 48,
                                marginBottom: 8,
                                borderRadius: 24,
                                background: "var(--red-fill)",
                                color: "var(--on-fill)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontWeight: 700,
                                fontSize: 14,
                            }}
                        >
                            {initials(displayName(p))}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                            {displayName(p)}
                            {isMe && <span style={{ color: "var(--brand)" }}> · {t("scoreboard.you")}</span>}
                        </div>
                        <div
                            className="font-display"
                            style={{ fontSize: 20, fontWeight: 700, color: "var(--brand)", marginTop: 2 }}
                        >
                            {p.points.toLocaleString()}
                        </div>
                        <div
                            className="flex items-center justify-center font-display text-2xl sm:text-[32px]"
                            style={{
                                height: heights[i],
                                marginTop: 10,
                                background: actualRank === 1 ? "var(--red-fill)" : "var(--card)",
                                border: `1px solid ${actualRank === 1 ? "var(--red-fill)" : "var(--line)"}`,
                                borderTopLeftRadius: "var(--r-md)",
                                borderTopRightRadius: "var(--r-md)",
                                borderBottom: "none",
                                color: actualRank === 1 ? "var(--on-fill)" : "var(--ink)",
                                fontWeight: 700,
                            }}
                        >
                            {actualRank}
                        </div>
                    </div>
                );
            })}
        </div>
    );

    return (
        <div style={{ display: "grid", gap: 24 }}>
            {!controls && podium}

            {/* table */}
            <div className="card overflow-hidden">
                {/* In one place with and without rows: a press must not lose the focus. */}
                {controls && (
                    <div className="flex flex-wrap items-center gap-3" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
                        {controls}
                    </div>
                )}
                {/* Below the controls: it comes and goes with the points, and they must not move under the finger. */}
                {controls && podium && <div className="px-4 pt-4" style={{ borderBottom: "1px solid var(--line)" }}>{podium}</div>}
                {!hasEntries && (
                    <div className="text-ink2 text-center" style={{ padding: "44px 20px" }}>
                        <div
                            className="font-display"
                            style={{ fontSize: 22, fontWeight: 700, color: "var(--ink)", letterSpacing: -0.3 }}
                        >
                            {t("scoreboard.empty.heading")}
                        </div>
                        <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 8, maxWidth: 420, marginLeft: "auto", marginRight: "auto" }}>
                            {t("scoreboard.empty.message")}
                        </p>
                    </div>
                )}
                {hasEntries && <>
                <div role="table" aria-label={t("scoreboard.heading")} className="hidden md:block">
                {/* Desktop header */}
                <div
                    role="row"
                    className="eyebrow hidden md:grid"
                    style={{
                        gridTemplateColumns: "50px 1fr 80px 80px 80px 90px",
                        padding: "12px 18px",
                        borderBottom: "1px solid var(--line)",
                    }}
                >
                    <div role="columnheader">{t("table.rank")}</div>
                    <div role="columnheader">{t("table.player")}</div>
                    <div role="columnheader" style={{ textAlign: "right" }}>{t("table.exact")}</div>
                    <div role="columnheader" style={{ textAlign: "right" }}>{t("table.diff")}</div>
                    <div role="columnheader" style={{ textAlign: "right" }}>{t("table.result")}</div>
                    <div role="columnheader" style={{ textAlign: "right" }}>{t("table.total")}</div>
                </div>

                {/* Desktop rows */}
                <div role="rowgroup">
                    {entries.map((entry, index) => {
                        const rank = index + 1;
                        const isMe = entry.userId === currentUserId;
                        return (
                            <div
                                key={entry.userId}
                                role="row"
                                className="md:grid"
                                style={{
                                    gridTemplateColumns: "50px 1fr 80px 80px 80px 90px",
                                    padding: "14px 18px",
                                    borderTop: index ? "1px solid var(--line-soft)" : "none",
                                    alignItems: "center",
                                    fontSize: 14,
                                    background: isMe ? "var(--brand-soft)" : "transparent",
                                    borderLeft: isMe ? "2px solid var(--brand)" : "none",
                                    paddingLeft: isMe ? 16 : 18,
                                    color: isMe ? "var(--brand)" : "var(--ink)",
                                }}
                            >
                                <div role="cell" className="font-display" style={{ fontWeight: 700 }}>
                                    {rank}
                                </div>
                                <div role="cell" className="flex items-center gap-2.5">
                                    <span
                                        aria-hidden
                                        style={{
                                            width: 28,
                                            height: 28,
                                            borderRadius: 14,
                                            background: isMe ? "var(--brand-fill)" : "var(--paper)",
                                            color: isMe ? "var(--on-fill)" : "var(--ink)",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: 12,
                                            fontWeight: 700,
                                            fontFamily: "var(--font-display), Inter, sans-serif",
                                        }}
                                    >
                                        {initials(displayName(entry))}
                                    </span>
                                    <div>
                                        <div style={{ fontWeight: isMe ? 700 : 600 }}>
                                            {displayName(entry)}
                                            <MarkList marks={marks[entry.userId]} />
                                            {isMe && ` · ${t("scoreboard.you")}`}
                                        </div>
                                        {entry.tag && entry.userName && (
                                            <div className="text-ink2" style={{ fontSize: 12, color: isMe ? "var(--brand)" : "var(--ink2)" }}>
                                                @{entry.userName}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div role="cell" className="font-display" style={{ textAlign: "right", fontWeight: 600 }}>
                                    {entry.predictedCount}
                                </div>
                                <div role="cell" style={{ textAlign: "right" }}>{entry.predictedDifference}</div>
                                <div role="cell" style={{ textAlign: "right" }}>{entry.predictedOutcome}</div>
                                <div
                                    role="cell"
                                    className="font-display"
                                    style={{ textAlign: "right", fontWeight: 700, color: isMe ? "var(--brand)" : "var(--ink)" }}
                                >
                                    {entry.points.toLocaleString()}
                                </div>
                            </div>
                        );
                    })}
                </div>

                </div>

                {/* Mobile list */}
                <div className="md:hidden">
                    <div
                        className="eyebrow"
                        style={{
                            padding: "10px 16px",
                            borderBottom: "1px solid var(--line)",
                            display: "flex",
                            justifyContent: "space-between",
                        }}
                    >
                        <span>{t("table.player")}</span>
                        <span>{t("table.pointsShort")}</span>
                    </div>
                    <ul>
                    {entries.map((entry, index) => {
                        const rank = index + 1;
                        const isMe = entry.userId === currentUserId;
                        return (
                            <li
                                key={entry.userId}
                                style={{
                                    padding: "12px 16px",
                                    borderTop: index ? "1px solid var(--line-soft)" : "none",
                                    background: isMe ? "var(--brand-soft)" : "transparent",
                                    borderLeft: isMe ? "2px solid var(--brand)" : "none",
                                }}
                            >
                                <div className="flex justify-between items-center">
                                    <div className="flex items-center gap-2.5">
                                        <span
                                            className="font-display"
                                            style={{ fontSize: 14, fontWeight: 700, width: 22, color: isMe ? "var(--brand)" : "var(--ink)" }}
                                        >
                                            {rank}
                                        </span>
                                        <span
                                            aria-hidden
                                            style={{
                                                width: 26,
                                                height: 26,
                                                borderRadius: 13,
                                                background: isMe ? "var(--brand-fill)" : "var(--paper)",
                                                color: isMe ? "var(--on-fill)" : "var(--ink)",
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                fontSize: 12,
                                                fontWeight: 700,
                                                fontFamily: "var(--font-display), Inter, sans-serif",
                                            }}
                                        >
                                            {initials(displayName(entry))}
                                        </span>
                                        <span style={{ fontSize: 14, fontWeight: isMe ? 700 : 600, color: isMe ? "var(--brand)" : "var(--ink)" }}>
                                            {displayName(entry)}
                                            <MarkList marks={marks[entry.userId]} />
                                            {isMe && ` · ${t("scoreboard.you")}`}
                                        </span>
                                    </div>
                                    <span
                                        className="font-display"
                                        style={{ fontSize: 15, fontWeight: 700, color: isMe ? "var(--brand)" : "var(--ink)" }}
                                    >
                                        {entry.points.toLocaleString()}
                                    </span>
                                </div>
                                <div
                                    className="flex flex-wrap gap-x-4 gap-y-1 text-ink2"
                                    style={{ marginTop: 6, paddingLeft: 54, fontSize: 12 }}
                                >
                                    <span>{t("scoreboard.statsExact", { count: entry.predictedCount })}</span>
                                    <span>{t("scoreboard.statsDiff", { count: entry.predictedDifference })}</span>
                                    <span>{t("scoreboard.statsResult", { count: entry.predictedOutcome })}</span>
                                </div>
                            </li>
                        );
                    })}
                    </ul>
                </div>
                </>}
            </div>

            {/* footer note for user not in top list */}
            {meEntry && meRank && (
                <div
                    className="text-ink2"
                    style={{ fontSize: 12, textAlign: "center", letterSpacing: 0.2 }}
                >
                    {t("scoreboard.ranked")} <span style={{ color: "var(--brand)", fontWeight: 700 }}>#{meRank}</span> {t("scoreboard.rankedWith")}{" "}
                    <span style={{ color: "var(--brand)", fontWeight: 700 }}>{meEntry.points.toLocaleString()}</span> {t("common.pointsShort").replace(/\.$/, "")}.
                </div>
            )}
        </div>
    );
}
