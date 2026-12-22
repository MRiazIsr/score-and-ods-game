"use client";

import { useTranslations } from "next-intl";
import type { TeamFormResult } from "@/app/server/services/auth/CompetitionsService";

interface FormDotsProps {
    form: TeamFormResult[];
    teamName?: string;
    align?: "start" | "end";
    size?: "sm" | "md";
}

const SLOTS = 5;
/** Shapes differ too, for those who cannot tell green from red: a dot, a dash and a ring. */
const SHAPES: Record<"W" | "D" | "L", React.CSSProperties> = {
    W: { background: "var(--win)" },
    D: { background: "var(--ink2)", height: 3 },
    L: { border: "2px solid var(--danger)" },
};
const EMPTY = "var(--line)";

export function FormDots({ form, teamName, align = "start", size = "sm" }: FormDotsProps) {
    const t = useTranslations("match");
    const tAria = useTranslations("aria");
    const dotSize = size === "md" ? 10 : 8;
    const gap = size === "md" ? 5 : 4;

    // Show oldest → newest left-to-right; the service returns newest first.
    const ordered = [...form].slice(0, SLOTS).reverse();
    const padCount = Math.max(0, SLOTS - ordered.length);

    return (
        <div
            className="flex items-center"
            style={{
                gap,
                justifyContent: align === "end" ? "flex-end" : "flex-start",
            }}
            role={teamName ? "img" : undefined}
            aria-label={teamName ? tAria("lastResults", { team: teamName, results: ordered.length ? ordered.map((r) => tAria(`result.${r.result}`)).join(", ") : t("noRecentForm") }) : undefined}
        >
            {Array.from({ length: padCount }).map((_, i) => (
                <span
                    key={`empty-${i}`}
                    style={{
                        width: dotSize,
                        height: dotSize,
                        borderRadius: 999,
                        background: EMPTY,
                        display: "inline-block",
                    }}
                />
            ))}
            {ordered.map((r, i) => {
                const tip = `${t(r.isHome ? "homeOpponent" : "awayOpponent", { opponent: r.opponent })} · ${r.scored}–${r.conceded} · ${t(`result.${r.result}`)}${
                    r.decidedBy ? ` · ${t(r.decidedBy === "P" ? "decidedPenalties" : "decidedExtraTime")}` : ""
                }`;
                return (
                    <span
                        key={`${r.matchId}-${i}`}
                        title={tip}
                        style={{
                            width: dotSize,
                            height: dotSize,
                            borderRadius: 999,
                            display: "inline-block",
                            cursor: "default",
                            ...SHAPES[r.result],
                        }}
                    />
                );
            })}
        </div>
    );
}
