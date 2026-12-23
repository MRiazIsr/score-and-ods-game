import type { ReactNode } from "react";

interface StatCardProps {
    label: string;
    value: ReactNode;
    sub?: string;
    hero?: boolean;
}

export function StatCard({ label, value, sub, hero = false }: StatCardProps) {
    if (hero) {
        return (
            <div
                className="p-3.5 sm:p-5"
                style={{
                    background: "var(--brand-fill)",
                    color: "var(--on-fill)",
                    borderRadius: 8,
                    position: "relative",
                    overflow: "hidden",
                }}
            >
                <div
                    className="uppercase"
                    style={{
                        fontSize: 12,
                        color: "var(--on-fill-65)",
                        fontWeight: 600,
                        letterSpacing: 0.5,
                    }}
                >
                    {label}
                </div>
                <div
                    className="font-display text-[34px] sm:text-[44px]"
                    style={{ fontWeight: 700, marginTop: 4, letterSpacing: -1 }}
                >
                    {value}
                </div>
                {sub && (
                    <div style={{ fontSize: 12, color: "var(--on-fill-65)", marginTop: 2 }}>
                        {sub}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div
            className="p-3.5 sm:p-[18px]"
            style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 8,
            }}
        >
            <div
                className="uppercase"
                style={{ fontSize: 12, color: "var(--ink2)", fontWeight: 600, letterSpacing: 0.5 }}
            >
                {label}
            </div>
            <div
                className="font-display text-[26px] sm:text-[30px]"
                style={{ fontWeight: 700, marginTop: 4, letterSpacing: -0.8 }}
            >
                {value}
            </div>
            {sub && <div style={{ fontSize: 12, color: "var(--ink2)", marginTop: 2 }}>{sub}</div>}
        </div>
    );
}
