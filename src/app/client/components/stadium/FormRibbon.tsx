"use client";

import { useTranslations } from "next-intl";

export type FormResult = "W" | "D" | "L";

interface FormRibbonProps {
    results: FormResult[];
    align?: "start" | "center" | "end";
}

const toneMap: Record<FormResult, { bg: string; fg: string }> = {
    W: { bg: "var(--win-soft)", fg: "var(--win-ink)" },
    D: { bg: "var(--line)", fg: "var(--ink2)" },
    L: { bg: "var(--loss-soft)", fg: "var(--loss-ink)" },
};

export function FormRibbon({ results, align = "center" }: FormRibbonProps) {
    const t = useTranslations("match");
    const tAria = useTranslations("aria");
    if (!results.length) {
        return (
            <div style={{ fontSize: 12, color: "var(--ink2)", textAlign: align }}>{t("noRecentForm")}</div>
        );
    }

    return (
        <div
            role="img"
            aria-label={results.map((r) => tAria(`result.${r}`)).join(", ")}
            style={{
                display: "flex",
                gap: 4,
                justifyContent:
                    align === "start" ? "flex-start" : align === "end" ? "flex-end" : "center",
            }}
        >
            {results.map((r, i) => {
                const { bg, fg } = toneMap[r];
                return (
                    <span
                        key={i}
                        className="font-display uppercase"
                        style={{
                            width: 20,
                            height: 20,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: "var(--r-sm)",
                            background: bg,
                            color: fg,
                            fontSize: 12,
                            fontWeight: 700,
                            letterSpacing: 0.4,
                        }}
                    >
                        {t(`result.${r}`)}
                    </span>
                );
            })}
        </div>
    );
}
