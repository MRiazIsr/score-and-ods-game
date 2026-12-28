/**
 * Every tournament on the site, in the order of the lists. The code is stored and stands in addresses; for football it is
 * also the code of the competition. `timeZone`: whose midnight ends a day of its matches. A new football league needs a record here and its key in scripts/fetcher/syncOdds.ts.
 */
export const TOURNAMENTS = {
    PL: { name: "Premier League", emblem: "https://crests.football-data.org/PL.png", sport: "football", timeZone: "UTC", competitionId: 2021 },
    CL: { name: "Champions League", emblem: "https://crests.football-data.org/CL.png", sport: "football", timeZone: "UTC", competitionId: 2001 },
    NHL: { name: "NHL", emblem: "https://assets.nhle.com/logos/nhl/svg/NHL_light.svg", sport: "hockey", timeZone: "America/New_York", competitionId: null },
} as const;

export type TournamentCode = keyof typeof TOURNAMENTS;
export type Sport = (typeof TOURNAMENTS)[TournamentCode]["sport"];

export const TOURNAMENT_CODES = Object.keys(TOURNAMENTS) as TournamentCode[];

/** The one sport of a page, for the logo in the header. Undefined when there are several. */
export function sportOf(codes: readonly TournamentCode[]): Sport | undefined {
    const sports = new Set(codes.map((code) => TOURNAMENTS[code].sport));
    return sports.size === 1 ? [...sports][0] : undefined;
}

/** The known codes among `raw`, each once and in the order of TOURNAMENTS. */
export function tournamentCodes(raw: unknown[]): TournamentCode[] {
    return TOURNAMENT_CODES.filter((code) => raw.includes(code));
}
