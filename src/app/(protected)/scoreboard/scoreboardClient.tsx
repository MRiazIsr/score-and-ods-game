"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import type { ScoreBoardEntry, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { CompetitionDropdown } from "@/app/client/components/ui/CompetitionDropdown";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import { PeriodToggle } from "@/app/client/components/ui/PeriodToggle";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { Chip } from "@/app/client/components/stadium/Chip";
import { getScoreBoardEntries } from "@/app/actions/scoreboard";
import { useFailure } from "@/app/client/lib/useFailure";
import { PageHead } from "@/app/client/components/ui/PageHead";

interface ScoreboardClientProps {
    defaultTournament: TournamentCode;
    /** The default tournament for the season. */
    initialEntries: ScoreBoardEntry[];
    currentUserId?: string;
}

export default function ScoreBoardClient({
    defaultTournament,
    initialEntries,
    currentUserId,
}: ScoreboardClientProps) {
    const t = useTranslations();
    const failure = useFailure();
    const [code, setCode] = useState(defaultTournament);
    const [entries, setEntries] = useState<ScoreBoardEntry[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [timeFilter, setTimeFilter] = useState<ScoreBoardPeriod>("season");
    const isInitial = code === defaultTournament && timeFilter === "season";
    const shown = isInitial ? initialEntries : entries;

    useEffect(() => {
        if (isInitial) return;
        let cancelled = false;
        async function loadScoreBoardData() {
            try {
                setLoading(true);
                setError(null);
                const loaded = await getScoreBoardEntries(code, timeFilter);
                if (!cancelled) setEntries(loaded);
            } catch (err) {
                console.error("Error fetching scoreboard data:", err);
                if (!cancelled) setError(failure(err, t("scoreboard.loadFailed")));
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        loadScoreBoardData();
        return () => {
            cancelled = true;
        };
    }, [isInitial, code, timeFilter, t, failure]);

    return (
        <div style={{ display: "grid", gap: 24 }}>
            <PageHead eyebrow={t("scoreboard.label")} title={t("scoreboard.heading")} text={t(code === "NHL" ? "nhl.subheading" : "scoreboard.subheading")} league={{ code, emblem: TOURNAMENTS[code].emblem }}>
                <PeriodToggle value={timeFilter} onChange={setTimeFilter} />
                <CompetitionDropdown selected={code} onSelect={setCode} />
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
            {!isInitial && loading ? (
                <Spinner />
            ) : !isInitial && error ? (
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
            ) : shown ? (
                <ScoreBoardTable data={{ entries: shown }} currentUserId={currentUserId} />
            ) : null}
        </div>
    );
}
