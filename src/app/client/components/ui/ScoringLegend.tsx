import { useTranslations } from "next-intl";
import { Chip } from "@/app/client/components/stadium/Chip";

const POINTS = [[3, "exact"], [2, "goalDiff"], [1, "outcome"]] as const;

/** What a pick earns, in one line above a table. */
export function ScoringLegend() {
    const t = useTranslations();
    return (
        <div className="card flex flex-wrap items-center gap-3" style={{ padding: "10px 14px" }}>
            <Chip tone="brand">{t("scoring.label")}</Chip>
            <span className="text-ink2" style={{ fontSize: 13 }}>
                {POINTS.map(([points, key], i) => (
                    <span key={key}>
                        {i > 0 && " · "}
                        <strong style={{ color: "var(--brand)", fontWeight: 700 }}>+{points}</strong> {t(`landing.scoring.${key}`)}
                    </span>
                ))}
            </span>
        </div>
    );
}
