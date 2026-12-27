"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { NhlBetPick } from "@prisma/client";
import { placeNhlBets } from "@/app/actions/nhlBets";
import { BetsBoard, type BetsTab } from "@/app/client/components/bets/BetsBoard";
import { ROUND_BUDGET, SEASON_BUDGET } from "@/app/server/services/betBank";
import type { NhlBetsData } from "@/app/server/services/nhlBets";

const MARKETS: NhlBetPick[][] = [
    ["HOME", "DRAW", "AWAY"],
    ["HOME_DRAW", "HOME_AWAY", "DRAW_AWAY"],
    ["OVER", "UNDER"],
];
/** For the rules, where the total has no game. */
const EXAMPLE_LINE = "6.5";

interface Props {
    data: NhlBetsData;
    currentUserId?: string;
    /** On the page of all bets, which keeps the tab and the data itself. */
    control?: { tab: BetsTab; onTab: (tab: BetsTab) => void; onRefresh: () => Promise<void> };
}

export function NhlBets({ data, currentUserId, control }: Props) {
    const t = useTranslations("nhl.bets");
    const tBets = useTranslations("bets");
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const router = useRouter();
    const [tab, onTab] = useState<BetsTab>("matches");
    const own = { tab, onTab, onRefresh: () => router.refresh() };

    const numbers = { season: SEASON_BUDGET.toLocaleString(tag), round: ROUND_BUDGET.toLocaleString(tag), max: data.maxPayout.toLocaleString(tag) };
    const pickName = (pick: NhlBetPick, line = "–") =>
        pick === "OVER" || pick === "UNDER" ? t(`pick.${pick}`, { line }) : tBets(`pick.${pick}`);

    return (
        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 24 }}>
            <BetsBoard<NhlBetPick>
                data={data}
                markets={MARKETS}
                names={{
                    pickName,
                    pickLabel: (pick, { home, away, line = "–" }) =>
                        pick === "OVER" || pick === "UNDER"
                            ? t(`label.${pick}`, { line })
                            : tBets(`pickLabel.${pick}`, { home: home.name, away: away.name }),
                }}
                rules={{
                    picks: MARKETS.flat().map((pick) => ({
                        name: pickName(pick, EXAMPLE_LINE),
                        text: pick === "OVER" || pick === "UNDER" ? t(`rules.${pick}`) : tBets(`rules.pick.${pick}`),
                    })),
                    game: [
                        tBets("rules.odds", numbers), tBets("rules.express"), t("rules.time"), t("rules.total"),
                        tBets("rules.cancelled"), tBets("rules.final"), t("rules.coins", numbers),
                    ],
                }}
                noOdds={t("noOdds")}
                {...(control ?? own)}
                currentUserId={currentUserId}
                onPlace={(roundId, slips) => placeNhlBets({ roundId, slips })}
            />
        </section>
    );
}
