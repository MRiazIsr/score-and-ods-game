"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { BetPick, NhlBetPick } from "@prisma/client";
import { placeBets } from "@/app/actions/bets";
import { placeNhlBets } from "@/app/actions/nhlBets";
import { BetsBoard, type BetsTab } from "@/app/client/components/bets/BetsBoard";
import { TOURNAMENTS, type Sport, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { ROUND_BUDGET, SEASON_BUDGET } from "@/app/server/services/betBank";
import type { TournamentBets } from "@/app/server/services/tournamentBets";

type Pick = BetPick | NhlBetPick;

const RESULT: Pick[][] = [
    ["HOME", "DRAW", "AWAY"],
    ["HOME_DRAW", "HOME_AWAY", "DRAW_AWAY"],
];

/** What differs by sport. The texts are in `sport.<sport>.bets`. */
const SPORTS = {
    football: { markets: [...RESULT, ["OVER_2_5", "UNDER_2_5"]], rules: ["time"], place: placeBets },
    hockey: { markets: [...RESULT, ["OVER", "UNDER"]], rules: ["time", "total"], place: placeNhlBets },
} satisfies Record<Sport, { markets: Pick[][]; rules: string[]; place: unknown }>;

/** For the rules, where the total has no match. */
const EXAMPLE_LINE = "6.5";

/** What everybody has at the start and gets every round, as text. */
function useBudgets() {
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    return { season: SEASON_BUDGET.toLocaleString(tag), round: ROUND_BUDGET.toLocaleString(tag) };
}

/** The game in two sentences, as text. */
export function BetsIntro({ code }: { code: TournamentCode }) {
    return useTranslations("sport")(`${TOURNAMENTS[code].sport}.bets.intro`, useBudgets());
}

interface Props {
    code: TournamentCode;
    bets: TournamentBets;
    currentUserId?: string;
    /** On the page of all bets, which keeps the tab and the data itself. */
    control?: { tab: BetsTab; onTab: (tab: BetsTab) => void; onRefresh: () => Promise<void> };
}

/** The betting game of one tournament. */
export function TournamentBoard({ code, bets, currentUserId, control }: Props) {
    const t = useTranslations("bets");
    const { sport } = TOURNAMENTS[code];
    const tSport = useTranslations(`sport.${sport}.bets`);
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const router = useRouter();
    const [tab, onTab] = useState<BetsTab>("matches");
    const own = { tab, onTab, onRefresh: () => router.refresh() };

    const { markets, rules, place } = SPORTS[sport];
    const numbers = { ...useBudgets(), max: bets.maxPayout.toLocaleString(tag) };
    const pickName = (pick: Pick, line = "–") => t(`pick.${pick}`, { line });

    return (
        <BetsBoard<Pick>
            data={bets}
            markets={markets}
            names={{
                pickName,
                pickLabel: (pick, { home, away, line = "–" }) => t(`pickLabel.${pick}`, { home: home.name, away: away.name, line }),
            }}
            rules={{
                picks: markets.flat().map((pick) => ({ name: pickName(pick, EXAMPLE_LINE), text: t(`rules.pick.${pick}`) })),
                game: [
                    t("rules.odds", numbers), t("rules.express"), ...rules.map((rule) => tSport(`rules.${rule}`)),
                    t("rules.cancelled"), t("rules.final"), tSport("rules.coins", numbers),
                ],
            }}
            noOdds={tSport("noOdds")}
            {...(control ?? own)}
            currentUserId={currentUserId}
            onPlace={(roundId, slips) => place({ roundId, slips })}
        />
    );
}
