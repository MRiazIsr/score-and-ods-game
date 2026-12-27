import type { CSSProperties } from "react";

interface LogoProps {
    size?: number;
    label?: string;
}

/** The mark is the middle of a playing field. Its colors follow the sport of the page, see .logo-mark in globals.css. */
export function AppLogo({ size = 28, label = "Pick The Score" }: LogoProps) {
    const markStyle: CSSProperties = {
        width: size,
        height: size,
        borderRadius: size / 2,
        position: "relative",
        overflow: "hidden",
        flexShrink: 0,
    };
    return (
        <span className="flex items-center gap-2 whitespace-nowrap font-display font-bold tracking-tight" style={{ fontSize: size * 0.65 }}>
            <span className="logo-mark" style={markStyle}>
                <span
                    style={{
                        position: "absolute",
                        inset: size * 0.21,
                        borderRadius: size * 0.28,
                        border: "1.5px solid",
                    }}
                />
                <span
                    style={{
                        position: "absolute",
                        left: "50%",
                        top: 0,
                        bottom: 0,
                        width: 1.5,
                        background: "currentColor",
                        transform: "translateX(-50%)",
                    }}
                />
            </span>
            <span>{label}</span>
        </span>
    );
}
