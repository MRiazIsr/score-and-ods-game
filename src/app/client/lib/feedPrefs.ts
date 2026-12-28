import { useOptimistic, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setFavoriteTeam, showTournament } from "@/app/actions/feed";
import { useFailure } from "@/app/client/lib/useFailure";
import type { FeedPrefs } from "@/app/server/modules/feed/types";
import type { Sport, TournamentCode } from "@/app/server/modules/leagues/tournaments";

type Change = { tournament: TournamentCode; shown: boolean } | { sport: Sport; teamId: number; favorite: boolean };

const toggled = <T>(list: T[], value: T, present: boolean): T[] => {
    const rest = list.filter((v) => v !== value);
    return present ? [...rest, value] : rest;
};

export function applyChange(prefs: FeedPrefs, change: Change): FeedPrefs {
    if ("tournament" in change) return { ...prefs, hidden: toggled(prefs.hidden, change.tournament, !change.shown) };
    const { sport, teamId, favorite } = change;
    return { ...prefs, teams: { ...prefs.teams, [sport]: toggled(prefs.teams[sport], teamId, favorite) } };
}

const send = (c: Change) => ("tournament" in c ? showTournament(c.tournament, c.shown) : setFavoriteTeam(c.sport, c.teamId, c.favorite));

/** The choice for the home page. A change shows at once and goes back by itself when it could not be saved. */
export function useFeedPrefs(saved: FeedPrefs) {
    const [prefs, show] = useOptimistic(saved, applyChange);
    const t = useTranslations("feed");
    const failure = useFailure();
    const [error, setError] = useState<string>();
    const [, startTransition] = useTransition();
    const change = (c: Change) => {
        setError(undefined); // here, not after a success: that could hide the failure of another quick tap
        startTransition(async () => {
            show(c);
            try {
                if (!(await send(c)).ok) setError(t("failed"));
            } catch (err) {
                setError(failure(err, t("failed"))); // offline or an old page
            }
        });
    };
    return { prefs, change, error };
}
