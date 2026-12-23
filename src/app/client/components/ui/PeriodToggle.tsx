import { useTranslations } from "next-intl";
import type { ScoreBoardPeriod } from "@/app/server/modules/competitions/types";

/** Week / season / all time switch of the leaderboards. */
export function PeriodToggle({ value, onChange }: { value: ScoreBoardPeriod; onChange: (period: ScoreBoardPeriod) => void }) {
    const t = useTranslations();
    const periods = [
        { id: "week", label: t("time.week") },
        { id: "season", label: t("time.season") },
        { id: "all", label: t("time.allTime") },
    ] as const;
    return (
        <div
            role="group"
            aria-label={t("aria.period")}
            className="flex"
            style={{ background: "var(--card)", border: "1px solid var(--line)", padding: 3, borderRadius: 6, gap: 2 }}
        >
            {periods.map(({ id, label }) => {
                const active = id === value;
                return (
                    <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange(id)}
                        style={{
                            padding: "7px 14px",
                            fontSize: 13,
                            fontWeight: 600,
                            borderRadius: 4,
                            border: "none",
                            cursor: "pointer",
                            background: active ? "var(--red-fill)" : "transparent",
                            color: active ? "var(--on-fill)" : "var(--ink2)",
                            transition: "background 0.15s, color 0.15s",
                        }}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
