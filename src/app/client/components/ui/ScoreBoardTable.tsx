"use client";

import { useTranslations } from "next-intl";
import type { ScoreBoardData, ScoreBoardEntry } from "@/app/server/modules/competitions/types";

interface ScoreBoardTableProps {
    data: ScoreBoardData;
    currentUserId?: string;
}

function avatarLabel(name: string) {
    const parts = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "??";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function displayName(entry: { tag: string | null; userName: string }): string {
    return entry.tag && entry.tag.length > 0 ? entry.tag : `@${entry.userName}`;
}

export function ScoreBoardTable({ data, currentUserId }: ScoreBoardTableProps) {
    const t = useTranslations();
    const entries = data.entries || [];
    const hasEntries = entries.length > 0;

    if (!hasEntries) {
        return (
            <div
                className="text-ink2"
                style={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    padding: "44px 20px",
                    textAlign: "center",
                }}
            >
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
        );
    }

    // No medals for zero points.
    const top3: ScoreBoardEntry[] = entries.slice(0, 3).filter((e) => e.points > 0);

    const heights: Record<number, number> = { 0: 92, 1: 118, 2: 76 };
    const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
    const podiumOrder: Array<ScoreBoardEntry | undefined> = [1, 0, 2].map((idx) => top3[idx]);

    const meEntry = entries.find((e) => e.userId === currentUserId);
    const meRank = meEntry ? entries.findIndex((e) => e.userId === meEntry.userId) + 1 : undefined;

    return (
        <div style={{ display: "grid", gap: 24 }}>
            {/* podium */}
            {top3.length > 0 && (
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
                                    {avatarLabel(displayName(p))}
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
                                        borderTopLeftRadius: 6,
                                        borderTopRightRadius: 6,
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
            )}

            {/* table */}
            <div
                style={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    overflow: "hidden",
                }}
            >
                <div role="table" aria-label={t("scoreboard.heading")} className="hidden md:block">
                {/* Desktop header */}
                <div
                    role="row"
                    className="hidden md:grid uppercase"
                    style={{
                        gridTemplateColumns: "50px 1fr 80px 80px 80px 90px",
                        padding: "12px 18px",
                        borderBottom: "1px solid var(--line)",
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--ink2)",
                        letterSpacing: 0.5,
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
                                        {avatarLabel(displayName(entry))}
                                    </span>
                                    <div>
                                        <div style={{ fontWeight: isMe ? 700 : 600 }}>
                                            {displayName(entry)}
                                            {isMe && ` · ${t("scoreboard.you")}`}
                                        </div>
                                        {entry.tag && (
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
                        className="uppercase"
                        style={{
                            padding: "10px 16px",
                            borderBottom: "1px solid var(--line)",
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ink2)",
                            letterSpacing: 0.5,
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
                                            {avatarLabel(displayName(entry))}
                                        </span>
                                        <span style={{ fontSize: 14, fontWeight: isMe ? 700 : 600, color: isMe ? "var(--brand)" : "var(--ink)" }}>
                                            {displayName(entry)}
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
