import { useTranslations } from "next-intl";
import type { ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { Segmented } from "./Segmented";

/** Week / season / all time switch of the leaderboards. */
export function PeriodToggle({ value, onChange }: { value: ScoreBoardPeriod; onChange: (period: ScoreBoardPeriod) => void }) {
    const t = useTranslations();
    return (
        <Segmented
            ariaLabel={t("aria.period")}
            value={value}
            onChange={onChange}
            options={[
                { id: "week", label: t("time.week") },
                { id: "season", label: t("time.season") },
                { id: "all", label: t("time.allTime") },
            ]}
        />
    );
}
