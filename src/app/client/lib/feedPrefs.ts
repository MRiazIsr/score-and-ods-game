import { useOptimistic, useState, useTransition } from "react";
import { setFavoriteTeam, showTournament } from "@/app/actions/feed";
import type { FeedPrefs, Sport } from "@/app/server/modules/feed/types";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";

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
    const [failed, setFailed] = useState(false);
    const [, startTransition] = useTransition();
    const change = (c: Change) => {
        setFailed(false); // here, not after a success: that could hide the failure of another quick tap
        startTransition(async () => {
            show(c);
            const { ok } = await send(c).catch(() => ({ ok: false })); // offline
            if (!ok) setFailed(true);
        });
    };
    return { prefs, change, failed };
}
