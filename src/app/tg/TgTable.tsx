import { useState } from "react";
import { useTranslations } from "next-intl";
import { MarkList } from "@/app/client/components/leagues/PrizeMarks";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { Segmented } from "@/app/client/components/ui/Segmented";
import { Spinner } from "@/app/client/components/ui/Spinner";
import type { leagueTable } from "@/app/server/services/channelPlay";
import { Problem } from "./Problem";
import { useLeague } from "./useLeague";
import type { Telegram } from "./useTelegram";

type Table = Awaited<ReturnType<typeof leagueTable>>;
type Row = Table["rows"][number];

const PERIODS = ["week", "season"] as const;

export function TgTable({ telegram }: { telegram: Telegram }) {
    const t = useTranslations("app.table");
    const [period, setPeriod] = useState<(typeof PERIODS)[number]>("season");
    return (
        <div className="grid gap-4">
            <Segmented ariaLabel={t("period")} options={PERIODS.map((id) => ({ id, label: t(id) }))} value={period} onChange={setPeriod} />
            <Rows key={period} telegram={telegram} period={period} />
        </div>
    );
}

function Rows({ telegram, period }: { telegram: Telegram; period: string }) {
    const t = useTranslations("app.table");
    const { data, failure, load } = useLeague<Table>(telegram, `/table?period=${period}`);

    const problem = failure && <Problem failure={failure} retry={load} />;
    if (!data) return problem ?? <Spinner />;
    return (
        <>
            {problem}
            {data.rows.length === 0 ? <EmptyState text={t(period === "week" ? "emptyWeek" : "empty")} /> : (
                <>
                    <p className="text-ink2" style={{ fontSize: 14 }}>{t("players", { count: data.players })}</p>
                    {/* clip and not hidden, which would stop the sticky row */}
                    <div className="card overflow-clip">
                        <table className="w-full border-separate border-spacing-0" style={{ fontSize: 15 }}>
                            <thead>
                                <tr>{(["place", "player", "points"] as const).map((key) => <th key={key} className="p-0"><span className="sr-only">{t(key)}</span></th>)}</tr>
                            </thead>
                            <tbody className="[&>tr:first-child>td]:border-t-0">{data.rows.map((row) => <PlayerRow key={row.place} row={row} />)}</tbody>
                            {data.below.length > 0 && (
                                <tfoot className="sticky" style={{ bottom: "max(env(safe-area-inset-bottom, 0px), var(--tg-safe-area-inset-bottom, 0px))" }}>
                                    {data.below.map((row) => <PlayerRow key={row.place} row={row} />)}
                                </tfoot>
                            )}
                        </table>
                    </div>
                </>
            )}
        </>
    );
}

function PlayerRow({ row: { place, name, points, mine, marks } }: { row: Row }) {
    const t = useTranslations("app.table");
    // A background always: the rows stuck to the bottom would let the others show through.
    const cell = `border-t border-line px-3 py-2.5 align-top ${mine ? "bg-brand-soft font-bold text-brand" : "bg-[var(--card)]"}`;
    return (
        <tr>
            <td className={`${cell} font-display w-12 whitespace-nowrap font-bold`}>{place}</td>
            <td className={cell} style={{ overflowWrap: "anywhere" }}><bdi>{name}</bdi><MarkList marks={marks} />{mine && ` · ${t("you")}`}</td>
            <td className={`${cell} font-display w-14 text-right font-bold`}>{points}</td>
        </tr>
    );
}
