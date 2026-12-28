import type { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import type { PickInput } from "@/app/server/modules/leagues/view";
import type { openLeague, savePicks } from "@/app/server/modules/telegram/play";

/** The pictures and colors of the channel's own look. */
export type Face = Awaited<ReturnType<typeof privateLeagueRepository.face>>;
export type League = Awaited<ReturnType<typeof openLeague>> & { face?: Face };
export type Results = Awaited<ReturnType<typeof savePicks>>;
/** `gone`: the server refused a pick because the game is not in the league any more. */
export type Game = League["games"][number] & { gone?: boolean };

/** null: the field is empty. */
export interface Score { home: number | null; away: number | null }
/** What was typed and not saved yet, by game id. Kept apart from the games, so a re-read list cannot overwrite it. */
export type Typed = Record<number, Score>;

const EMPTY: Score = { home: null, away: null };

export const isOpen = (game: Game, now: number) => game.open && !game.gone && Date.parse(game.startsAt) > now;

/** For the widget, which shows only the first few: a game in play must not push an open one behind "Show more". */
export const openFirst = (games: Game[], now: number) => [...games.filter((g) => isOpen(g, now)), ...games.filter((g) => !isOpen(g, now))];

export const shownScore = (game: Game, typed: Typed): Score => typed[game.id] ?? game.pick ?? EMPTY;

const isSame = (a: Score | null | undefined, b: Score | null | undefined) => a?.home === b?.home && a?.away === b?.away;

/** Half filled, or a saved pick wiped out: it is not sent, and the player has to know. */
export function isIncomplete(game: Game, typed: Typed): boolean {
    const { home, away } = shownScore(game, typed);
    return home === null || away === null ? home !== away || !!game.pick : false;
}

export const countIncomplete = (games: Game[], typed: Typed, now: number) =>
    games.filter((g) => isOpen(g, now) && isIncomplete(g, typed)).length;

/** CompactScoreInput lets a pasted "2.5" through. */
export const isWhole = ({ home, away }: Score) => [home, away].every((n) => n === null || Number.isInteger(n));

/**
 * What "Save" sends. Before the player has `joined` this league also the picks saved in another channel:
 * sending them is the only way into the table here.
 */
export function changedPicks(games: Game[], typed: Typed, joined: boolean, now: number): PickInput[] {
    return games.flatMap((game) => {
        const { home, away } = shownScore(game, typed);
        const changed = home !== null && away !== null && !(joined && isSame({ home, away }, game.pick));
        return changed && isOpen(game, now) ? [{ gameId: game.id, home, away }] : [];
    });
}

export function withResults(games: Game[], sent: PickInput[], results: Results): Game[] {
    return games.map((game) => {
        const pick = sent.find((p) => p.gameId === game.id);
        const result = results.find((r) => r.gameId === game.id)?.result;
        if (!pick || !result) return game;
        if (result === "saved") return { ...game, pick: { home: pick.home, away: pick.away } };
        return result === "closed" ? { ...game, open: false } : { ...game, gone: true };
    });
}

/** Drops the saved scores, but not one that was changed while the request was on its way. */
export function afterSave(typed: Typed, sent: PickInput[], results: Results): Typed {
    const saved = new Set(results.filter((r) => r.result === "saved").map((r) => r.gameId));
    const rest = { ...typed };
    for (const pick of sent) if (saved.has(pick.gameId) && isSame(rest[pick.gameId], pick)) delete rest[pick.gameId];
    return rest;
}

/** When the next open game closes. */
export function nextStart(games: Game[], now: number): number | null {
    const starts = games.filter((g) => isOpen(g, now)).map((g) => Date.parse(g.startsAt));
    return starts.length ? Math.min(...starts) : null;
}
