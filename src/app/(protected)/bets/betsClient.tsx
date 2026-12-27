"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { BetPick } from "@prisma/client";
import { getBetsData, placeBets } from "@/app/actions/bets";
import { getNhlBetsData } from "@/app/actions/nhlBets";
import { BetsBoard, type BetsTab } from "@/app/client/components/bets/BetsBoard";
import { CompetitionDropdown } from "@/app/client/components/ui/CompetitionDropdown";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { useFailure } from "@/app/client/lib/useFailure";
import { stageLabel } from "@/app/client/lib/stageLabel";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { ROUND_BUDGET, SEASON_BUDGET } from "@/app/server/services/betBank";
import type { BetsData } from "@/app/server/services/BetsService";
import type { NhlBetsData } from "@/app/server/services/nhlBets";
import { NhlBets } from "../nhl/bets/NhlBets";

const RULES = ["odds", "express", "time", "cancelled", "final", "coins"] as const;
/** Stages where the matchday alone names the round. */
const LEAGUE_STAGES = ["", "REGULAR_SEASON", "LEAGUE_STAGE", "GROUP_STAGE"];

/** Shown side by side, in this order. */
const MARKETS: BetPick[][] = [
    ["HOME", "DRAW", "AWAY"],
    ["HOME_DRAW", "HOME_AWAY", "DRAW_AWAY"],
    ["OVER_2_5", "UNDER_2_5"],
];

type Loaded = { football: BetsData } | { nhl: NhlBetsData };

async function fetchBets(code: TournamentCode): Promise<Loaded | null> {
    const { competitionId } = TOURNAMENTS[code];
    if (competitionId === null) {
        const nhl = await getNhlBetsData();
        return nhl && { nhl };
    }
    const football = await getBetsData(competitionId);
    return football && { football };
}

interface Props {
    /** A football one. */
    defaultTournament: TournamentCode;
    /** Of the default tournament. May be some minutes old, as the menu preloads the page. */
    initialData: BetsData | null;
    currentUserId?: string;
}

export default function BetsClient({ defaultTournament, initialData, currentUserId }: Props) {
    const t = useTranslations("bets");
    const tAll = useTranslations();
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const [code, setCode] = useState(defaultTournament);
    const [loaded, setLoaded] = useState<Loaded | null>(initialData && { football: initialData });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string>();
    const failure = useFailure();
    const [tab, setTab] = useState<BetsTab>("matches");
    // Only the latest request may write: a slow answer for another tournament is dropped.
    const requestRef = useRef(0);

    const load = useCallback(async (asked: TournamentCode) => {
        const request = ++requestRef.current;
        const fresh = await fetchBets(asked).catch((err) => {
            setError(failure(err, t("loadFailed")));
            return null;
        });
        if (request !== requestRef.current) return;
        setLoaded((shown) => fresh ?? shown); // a failed refresh keeps what is on screen
        setLoading(false);
    }, [failure, t]);

    // Also on arrival, silently: odds change and matches start.
    useEffect(() => {
        load(code);
    }, [code, load]);

    const selectTournament = (next: TournamentCode) => {
        if (next === code) return;
        setCode(next);
        setLoaded(null);
        setLoading(true);
    };

    const coins = (n: number) => n.toLocaleString(tag);
    const data = loaded && "football" in loaded ? loaded.football : null;
    const numbers = data && { season: coins(data.seasonBudget), round: coins(data.roundBudget), max: coins(data.maxPayout) };
    const roundLabel = ({ stage, matchday }: { stage: string; matchday: number }) =>
        [
            LEAGUE_STAGES.includes(stage) ? "" : stageLabel(tAll, stage),
            matchday > 0 ? tAll("competition.mdLabel", { md: matchday }) : "",
        ].filter(Boolean).join(" · ");

    return (
        <div style={{ display: "grid", gap: 24 }}>
            <PageHead
                eyebrow={t("label")}
                title={t("heading")}
                league={{ code, emblem: TOURNAMENTS[code].emblem }}
                text={code === "NHL" ? tAll("nhl.bets.intro", { season: coins(SEASON_BUDGET), round: coins(ROUND_BUDGET) }) : numbers && t("subheading", numbers)}
            >
                <CompetitionDropdown selected={code} onSelect={selectTournament} />
            </PageHead>

            {loading ? (
                <Spinner />
            ) : loaded && "nhl" in loaded ? (
                <NhlBets data={loaded.nhl} currentUserId={currentUserId} control={{ tab, onTab: setTab, onRefresh: () => load(code) }} />
            ) : !data || !numbers ? (
                <EmptyState text={error ?? t("loadFailed")} />
            ) : (
                <BetsBoard<BetPick>
                    key={code} // another tournament starts with an empty slip
                    data={{
                        ...data,
                        rounds: data.rounds.map((r) => ({ id: r.id, label: roundLabel(r), matches: r.matches })),
                        slips: data.slips.map((s) => ({
                            ...s,
                            roundLabel: roundLabel(s),
                            legs: s.legs.map(({ cancelled, score, ...leg }) => ({ ...leg, void: cancelled, score: score && `${score.home}:${score.away}` })),
                        })),
                    }}
                    markets={MARKETS}
                    names={{
                        pickName: (pick) => t(`pick.${pick}`),
                        pickLabel: (pick, { home, away }) => t(`pickLabel.${pick}`, { home: home.name, away: away.name }),
                    }}
                    rules={{
                        picks: MARKETS.flat().map((pick) => ({ name: t(`pick.${pick}`), text: t(`rules.pick.${pick}`) })),
                        game: RULES.map((id) => t(`rules.${id}`, numbers)),
                    }}
                    noOdds={t("noOdds")}
                    tab={tab}
                    onTab={setTab}
                    currentUserId={currentUserId}
                    onPlace={(roundId, slips) => placeBets({ roundId, slips })}
                    onRefresh={() => load(code)}
                />
            )}
        </div>
    );
}
