"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Competition, ScoreBoardData, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { CompetitionDropdown } from "@/app/client/components/ui/CompetitionDropdown";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import { PeriodToggle } from "@/app/client/components/ui/PeriodToggle";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { Chip } from "@/app/client/components/stadium/Chip";
import { getScoreBoardData } from "@/app/actions/scoreboard";
import { PageHead } from "@/app/client/components/ui/PageHead";

interface ScoreboardClientProps {
    competitions: Competition[];
    defaultCompetitionId: number;
    currentUserId?: string;
}

export default function ScoreBoardClient({
    competitions,
    defaultCompetitionId,
    currentUserId,
}: ScoreboardClientProps) {
    const t = useTranslations();
    const [selectedCompetitionId, setSelectedCompetitionId] = useState(defaultCompetitionId);
    const [scoreBoardData, setScoreBoardData] = useState<ScoreBoardData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [timeFilter, setTimeFilter] = useState<ScoreBoardPeriod>("season");

    useEffect(() => {
        let cancelled = false;
        async function loadScoreBoardData() {
            try {
                setLoading(true);
                setError(null);
                const data = await getScoreBoardData(selectedCompetitionId, timeFilter);
                if (!cancelled) setScoreBoardData(data);
            } catch (err) {
                console.error("Error fetching scoreboard data:", err);
                if (!cancelled) setError(t("scoreboard.loadFailed"));
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        loadScoreBoardData();
        return () => {
            cancelled = true;
        };
    }, [selectedCompetitionId, timeFilter, t]);

    return (
        <div style={{ display: "grid", gap: 24 }}>
            <PageHead eyebrow={t("scoreboard.label")} title={t("scoreboard.heading")} text={t("scoreboard.subheading")} league={competitions.find((c) => c.id === selectedCompetitionId)}>
                <PeriodToggle value={timeFilter} onChange={setTimeFilter} />
                <CompetitionDropdown
                    competitions={competitions}
                    selectedCompetitionId={selectedCompetitionId}
                    onSelect={setSelectedCompetitionId}
                />
            </PageHead>

            {/* scoring legend */}
            <div className="card flex flex-wrap items-center gap-3" style={{ padding: "10px 14px" }}>
                <Chip tone="brand">{t("scoring.label")}</Chip>
                <span className="text-ink2" style={{ fontSize: 13 }}>
                    <strong style={{ color: "var(--brand)", fontWeight: 700 }}>+3</strong> {t("landing.scoring.exact")} ·{" "}
                    <strong style={{ color: "var(--brand)", fontWeight: 700 }}>+2</strong> {t("landing.scoring.goalDiff")} ·{" "}
                    <strong style={{ color: "var(--brand)", fontWeight: 700 }}>+1</strong> {t("landing.scoring.outcome")}
                </span>
            </div>

            {/* content */}
            {loading ? (
                <Spinner />
            ) : error ? (
                <div
                    role="alert"
                    style={{
                        background: "var(--error-wash)",
                        border: "1px solid var(--error-line)",
                        color: "var(--loss-ink)",
                        padding: "14px 18px",
                        borderRadius: "var(--r-lg)",
                        fontSize: 14,
                    }}
                >
                    {error}
                </div>
            ) : scoreBoardData ? (
                <ScoreBoardTable data={scoreBoardData} currentUserId={currentUserId} />
            ) : null}
        </div>
    );
}
