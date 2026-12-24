import type { CSSProperties } from "react";

/** The mark is the middle of a playing field: grass for football, ice with its red line for hockey. */
const TONES = {
    brand: { fill: "var(--logo-fill)", lines: "var(--on-fill)" },
    football: { fill: "var(--logo-football)", lines: "var(--on-fill)" },
    hockey: { fill: "#FFFFFF", lines: "var(--logo-fill)" },
    ink: { fill: "var(--dark-fill)", lines: "var(--on-fill)" },
};

interface LogoProps {
    size?: number;
    label?: string;
    /** `brand` is the original, for the pages of no single sport: before the sign-in and home. */
    tone?: keyof typeof TONES;
}

export function AppLogo({ size = 28, label = "Pick The Score", tone = "brand" }: LogoProps) {
    const { fill, lines } = TONES[tone];
    const markStyle: CSSProperties = {
        width: size,
        height: size,
        borderRadius: size / 2,
        background: fill,
        boxShadow: tone === "hockey" ? `inset 0 0 0 1.5px ${lines}` : undefined, // ice on a white header
        position: "relative",
        overflow: "hidden",
        flexShrink: 0,
    };
    return (
        <span className="flex items-center gap-2 whitespace-nowrap font-display font-bold tracking-tight" style={{ fontSize: size * 0.65 }}>
            <span style={markStyle}>
                <span
                    style={{
                        position: "absolute",
                        inset: size * 0.21,
                        borderRadius: size * 0.28,
                        border: `1.5px solid ${lines}`,
                    }}
                />
                <span
                    style={{
                        position: "absolute",
                        left: "50%",
                        top: 0,
                        bottom: 0,
                        width: 1.5,
                        background: lines,
                        transform: "translateX(-50%)",
                    }}
                />
            </span>
            <span>{label}</span>
        </span>
    );
}
