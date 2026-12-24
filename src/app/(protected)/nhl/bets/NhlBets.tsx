"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { NhlBetPick } from "@prisma/client";
import { placeNhlBets } from "@/app/actions/nhlBets";
import { BetsBoard, type BetsTab } from "@/app/client/components/bets/BetsBoard";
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
    seasonBudget: number;
    roundBudget: number;
    currentUserId: string;
}

export function NhlBets({ data, seasonBudget, roundBudget, currentUserId }: Props) {
    const t = useTranslations("nhl.bets");
    const tBets = useTranslations("bets");
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const router = useRouter();
    const [tab, setTab] = useState<BetsTab>("matches");

    const numbers = { season: seasonBudget.toLocaleString(tag), round: roundBudget.toLocaleString(tag), max: data.maxPayout.toLocaleString(tag) };
    const pickName = (pick: NhlBetPick, line = EXAMPLE_LINE) =>
        pick === "OVER" || pick === "UNDER" ? t(`pick.${pick}`, { line }) : tBets(`pick.${pick}`);

    return (
        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 24 }}>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{t("intro", numbers)}</p>
            <BetsBoard<NhlBetPick>
                data={data}
                markets={MARKETS}
                names={{
                    pickName,
                    pickLabel: (pick, { home, away, line = EXAMPLE_LINE }) =>
                        pick === "OVER" || pick === "UNDER"
                            ? t(`label.${pick}`, { line })
                            : tBets(`pickLabel.${pick}`, { home: home.name, away: away.name }),
                }}
                rules={{
                    picks: MARKETS.flat().map((pick) => ({
                        name: pickName(pick),
                        text: pick === "OVER" || pick === "UNDER" ? t(`rules.${pick}`) : tBets(`rules.pick.${pick}`),
                    })),
                    game: [
                        tBets("rules.odds", numbers), tBets("rules.express"), t("rules.time"), t("rules.total"),
                        tBets("rules.cancelled"), tBets("rules.final"), t("rules.coins", numbers),
                    ],
                }}
                noOdds={t("noOdds")}
                tab={tab}
                onTab={setTab}
                currentUserId={currentUserId}
                onPlace={(roundId, slips) => placeNhlBets({ roundId, slips })}
                onRefresh={() => router.refresh()}
            />
        </section>
    );
}
