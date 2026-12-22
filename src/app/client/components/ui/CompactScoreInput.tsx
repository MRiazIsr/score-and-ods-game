"use client";

import React from "react";

interface CompactScoreInputProps {
    /** null: nothing typed yet. */
    homeScore: number | null;
    awayScore: number | null;
    onHomeScoreChange: (value: number | null) => void;
    onAwayScoreChange: (value: number | null) => void;
    homeInputRef?: React.Ref<HTMLInputElement>;
    homeLabel: string;
    awayLabel: string;
    disabled?: boolean;
}

export const CompactScoreInput: React.FC<CompactScoreInputProps> = ({
    homeScore,
    awayScore,
    onHomeScoreChange,
    onAwayScoreChange,
    homeInputRef,
    homeLabel,
    awayLabel,
    disabled = false,
}) => {
    const clamp = (n: number) => Math.max(0, Math.min(99, n));
    const onInput = (value: string, set: (n: number | null) => void) => {
        if (disabled) return;
        if (value.trim() === "") return set(null);
        const n = Number(value);
        if (!Number.isNaN(n)) set(clamp(n));
    };

    const boxStyle: React.CSSProperties = {
        width: 44,
        height: 44,
        border: `1.5px solid ${disabled ? "var(--line)" : "var(--brand-ink)"}`,
        borderRadius: 6,
        background: disabled ? "var(--paper)" : "var(--card)",
        color: disabled ? "var(--ink2)" : "var(--ink)",
        fontSize: 22,
        fontWeight: 700,
        textAlign: "center",
        fontFamily: "var(--font-display), Inter, sans-serif",
        WebkitAppearance: "none",
        MozAppearance: "textfield",
        padding: 0,
    };

    return (
        <div className="flex items-center" style={{ gap: 8 }}>
            <input
                ref={homeInputRef}
                type="text"
                inputMode="numeric"
                value={homeScore ?? ""}
                onChange={(e) => onInput(e.target.value, onHomeScoreChange)}
                onFocus={(e) => !disabled && e.currentTarget.select()}
                disabled={disabled}
                style={boxStyle}
                aria-label={homeLabel}
            />
            <span
                aria-hidden
                className="font-display"
                style={{ color: "var(--ink2)", fontSize: 18, fontWeight: 500 }}
            >
                –
            </span>
            <input
                type="text"
                inputMode="numeric"
                value={awayScore ?? ""}
                onChange={(e) => onInput(e.target.value, onAwayScoreChange)}
                onFocus={(e) => !disabled && e.currentTarget.select()}
                disabled={disabled}
                style={boxStyle}
                aria-label={awayLabel}
            />
        </div>
    );
};
