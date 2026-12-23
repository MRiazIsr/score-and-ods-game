import type { ReactNode } from "react";

type Tone = "default" | "live" | "final" | "brand" | "warn";

interface ChipProps {
    children: ReactNode;
    tone?: Tone;
}

const toneMap: Record<Tone, { bg: string; fg: string }> = {
    default: { bg: "var(--line-soft)", fg: "var(--chip-ink)" },
    live: { bg: "var(--live-soft)", fg: "var(--live-ink)" },
    final: { bg: "var(--line)", fg: "var(--ink2)" },
    brand: { bg: "var(--brand-soft)", fg: "var(--brand)" },
    warn: { bg: "var(--loss-soft)", fg: "var(--loss-ink)" },
};

export function Chip({ children, tone = "default" }: ChipProps) {
    const { bg, fg } = toneMap[tone];
    return (
        <span
            className="inline-flex items-center gap-1 font-sans"
            style={{
                background: bg,
                color: fg,
                padding: "3px 6px",
                borderRadius: "var(--r-sm)",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 0.6,
                textTransform: "uppercase",
            }}
        >
            {tone === "live" && (
                <span
                    className="s1-pulse"
                    style={{
                        width: 5,
                        height: 5,
                        borderRadius: 999,
                        background: "var(--danger)",
                    }}
                />
            )}
            {children}
        </span>
    );
}
