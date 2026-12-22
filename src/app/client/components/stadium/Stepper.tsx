"use client";

import { useTranslations } from "next-intl";

interface StepperProps {
    /** null: nothing chosen yet. */
    value: number | null;
    onChange: (n: number) => void;
    max?: number;
    min?: number;
    color?: string;
    label: string;
    disabled?: boolean;
}

export function Stepper({
    value,
    onChange,
    max = 9,
    min = 0,
    color = "var(--ink)",
    label,
    disabled = false,
}: StepperProps) {
    const t = useTranslations("aria");
    const bump = (delta: number) => {
        if (disabled) return;
        // From an empty value "−" gives the minimum and "+" one more, so 0 is a single tap away.
        onChange(Math.max(min, Math.min(max, (value ?? min) + delta)));
    };

    const btn: React.CSSProperties = {
        width: 44,
        height: 44,
        flexShrink: 0,
        borderRadius: 22,
        border: "1.5px solid var(--line)",
        background: "var(--card)",
        fontSize: 18,
        cursor: disabled ? "not-allowed" : "pointer",
        color: "var(--ink2)",
        fontFamily: "inherit",
    };

    return (
        <div style={{ textAlign: "center" }}>
            <div
                className="uppercase"
                style={{ fontSize: 12, fontWeight: 700, color: "var(--ink2)", letterSpacing: 0.5, marginBottom: 10 }}
            >
                {label}
            </div>
            <div className="flex items-center justify-center" style={{ gap: 4 }}>
                <button type="button" onClick={() => bump(-1)} style={btn} aria-label={t("decrease", { label })}>
                    −
                </button>
                <div
                    className="font-display text-[52px] sm:text-[64px]"
                    style={{
                        fontWeight: 700,
                        minWidth: 44,
                        color,
                        lineHeight: 1,
                    }}
                >
                    {value ?? "–"}
                </div>
                <button type="button" onClick={() => bump(1)} style={btn} aria-label={t("increase", { label })}>
                    +
                </button>
            </div>
        </div>
    );
}
