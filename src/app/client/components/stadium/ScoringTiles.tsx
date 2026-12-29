import { useTranslations } from "next-intl";
import { SCORING_RULES } from "@/app/server/modules/scoring/standard";

/** What a prediction can earn, with an example for each. */
export function ScoringTiles() {
    const t = useTranslations("landing.scoring");
    const rows = [
        { pts: SCORING_RULES.exact, label: t("exact"), ex: t("exactExample") },
        { pts: SCORING_RULES.goalDiff, label: t("goalDiff"), ex: t("goalDiffExample") },
        { pts: SCORING_RULES.outcome, label: t("outcome"), ex: t("outcomeExample") },
    ];
    return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {rows.map((r) => (
                <div
                    key={r.pts}
                    style={{
                        padding: 14,
                        background: "var(--paper)",
                        borderRadius: "var(--r-md)",
                        border: "1px solid var(--line)",
                    }}
                >
                    <div
                        className="font-display"
                        style={{ fontSize: 32, fontWeight: 700, color: "var(--brand)", lineHeight: 1 }}
                    >
                        +{r.pts}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, marginTop: 8 }}>{r.label}</div>
                    <div className="font-mono text-ink2" style={{ fontSize: 12, marginTop: 3 }}>
                        {r.ex}
                    </div>
                </div>
            ))}
        </div>
    );
}
