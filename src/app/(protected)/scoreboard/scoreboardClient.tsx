"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Competition, ScoreBoardData, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { CompetitionDropdown } from "@/app/client/components/ui/CompetitionDropdown";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { Chip } from "@/app/client/components/stadium/Chip";
import { getScoreBoardData } from "@/app/actions/scoreboard";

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
            {/* top heading */}
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                <div>
                    <div
                        className="uppercase"
                        style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, color: "var(--ink2)" }}
                    >
                        {t("scoreboard.label")}
                    </div>
                    <h1
                        className="font-display text-[28px] sm:text-[36px]"
                        style={{ fontWeight: 700, letterSpacing: -0.8, marginTop: 6 }}
                    >
                        {t("scoreboard.heading")}
                    </h1>
                    <div className="text-ink2" style={{ fontSize: 14, marginTop: 4 }}>
                        {t("scoreboard.subheading")}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {/* segmented control */}
                    <div
                        role="group"
                        aria-label={t("aria.period")}
                        className="flex"
                        style={{
                            background: "var(--card)",
                            border: "1px solid var(--line)",
                            padding: 3,
                            borderRadius: 6,
                            gap: 2,
                        }}
                    >
                        {([
                            { id: "week", label: t("time.week") },
                            { id: "season", label: t("time.season") },
                            { id: "all", label: t("time.allTime") },
                        ] as const).map((tab) => {
                            const active = tab.id === timeFilter;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setTimeFilter(tab.id)}
                                    style={{
                                        padding: "7px 14px",
                                        fontSize: 13,
                                        fontWeight: 600,
                                        borderRadius: 4,
                                        border: "none",
                                        cursor: "pointer",
                                        background: active ? "var(--brand-ink)" : "transparent",
                                        color: active ? "var(--on-fill)" : "var(--ink2)",
                                        transition: "background 0.15s, color 0.15s",
                                    }}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                    <CompetitionDropdown
                        competitions={competitions}
                        selectedCompetitionId={selectedCompetitionId}
                        onSelect={setSelectedCompetitionId}
                    />
                </div>
            </div>

            {/* scoring legend */}
            <div
                className="flex flex-wrap items-center gap-3"
                style={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    padding: "10px 14px",
                }}
            >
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
                        borderRadius: 8,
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
