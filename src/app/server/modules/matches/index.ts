import { TOURNAMENTS, type Sport, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { football } from "./football";
import { hockey } from "./hockey";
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
