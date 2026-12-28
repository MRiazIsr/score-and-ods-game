"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { loadBets } from "@/app/actions/bets";
import type { BetsTab } from "@/app/client/components/bets/BetsBoard";
import { BetsIntro, TournamentBoard } from "@/app/client/components/bets/TournamentBoard";
import { CompetitionDropdown } from "@/app/client/components/ui/CompetitionDropdown";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { useFailure } from "@/app/client/lib/useFailure";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { TournamentBets } from "@/app/server/services/tournamentBets";

interface Props {
    defaultTournament: TournamentCode;
    /** Of the default tournament. May be some minutes old, as the menu preloads the page. */
    initialBets: TournamentBets | null;
    currentUserId?: string;
}

export default function BetsClient({ defaultTournament, initialBets, currentUserId }: Props) {
    const t = useTranslations("bets");
    const [code, setCode] = useState(defaultTournament);
    const [bets, setBets] = useState(initialBets);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string>();
    const failure = useFailure();
    const [tab, setTab] = useState<BetsTab>("matches");
    // Only the latest request may write: a slow answer for another tournament is dropped.
    const requestRef = useRef(0);

    const load = useCallback(async (asked: TournamentCode) => {
        const request = ++requestRef.current;
        const fresh = await loadBets(asked).catch((err) => {
            setError(failure(err, t("loadFailed")));
            return null;
        });
        if (request !== requestRef.current) return;
        setBets((shown) => fresh ?? shown); // a failed refresh keeps what is on screen
        setLoading(false);
    }, [failure, t]);

    // Also on arrival, silently: odds change and matches start.
    useEffect(() => {
        load(code);
    }, [code, load]);

    const selectTournament = (next: TournamentCode) => {
        if (next === code) return;
        setCode(next);
        setBets(null);
        setLoading(true);
    };

    return (
        <div style={{ display: "grid", gap: 24 }}>
            <PageHead eyebrow={t("label")} title={t("heading")} league={code} text={<BetsIntro code={code} />}>
                <CompetitionDropdown selected={code} onSelect={selectTournament} />
            </PageHead>

            {loading ? (
                <Spinner />
            ) : bets ? (
                <TournamentBoard
                    key={code} // another tournament starts with an empty slip
                    code={code}
                    bets={bets}
                    currentUserId={currentUserId}
                    control={{ tab, onTab: setTab, onRefresh: () => load(code) }}
                />
            ) : (
                <EmptyState text={error ?? t("loadFailed")} />
            )}
        </div>
    );
}
