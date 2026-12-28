import { TOURNAMENTS, type Sport, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { football } from "./football";
import { hockey } from "./hockey";
import type { MatchView } from "@/app/server/services/matchView";
import type { MatchSource } from "./types";

export type { MatchPart, MatchSource, PickResult } from "./types";

/** A new sport needs its adapter here. No `next` in this folder: the fetcher is built with it. */
export const MATCHES: Record<Sport, MatchSource> = { football, hockey };

export const matchesOf = (code: TournamentCode): MatchSource => MATCHES[TOURNAMENTS[code].sport];

/**
 * One number for a match of any sport, for the widget and the mini app: the ids of the sports overlap.
 * shortcut: the sign tells two sports apart, a third one needs the sport in the id.
 */
export const wireId = ({ sport, id }: { sport: Sport; id: number }): number => (sport === "football" ? -id : id);
export const fromWire = (id: number): { sport: Sport; id: number } => (id < 0 ? { sport: "football", id: -id } : { sport: "hockey", id });

/** Those of these tournaments that have one of the numbers. */
export async function findByWire(codes: TournamentCode[], ids: number[], userId: string | null, now: Date): Promise<MatchView[]> {
    const asked = ids.map(fromWire);
    const lists = await Promise.all(codes.map((code) => {
        const own = asked.filter((m) => m.sport === TOURNAMENTS[code].sport).map((m) => m.id);
        return own.length ? matchesOf(code).find(code, { ids: own }, userId, now) : [];
    }));
    return lists.flat();
}

export const byStart = (a: MatchView, b: MatchView) => a.startsAt.localeCompare(b.startsAt) || a.id - b.id;
