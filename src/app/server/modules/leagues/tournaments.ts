/** Tournaments a private league can compete in. The code is stored; for football it is also the code of the competition. */
export const TOURNAMENTS = {
    PL: { name: "Premier League", emblem: "https://crests.football-data.org/PL.png", competitionId: 2021 },
    CL: { name: "Champions League", emblem: "https://crests.football-data.org/CL.png", competitionId: 2001 },
    NHL: { name: "NHL", emblem: "https://assets.nhle.com/logos/nhl/svg/NHL_light.svg", competitionId: null },
} as const;

export type TournamentCode = keyof typeof TOURNAMENTS;

export const TOURNAMENT_CODES = Object.keys(TOURNAMENTS) as TournamentCode[];

/** The one sport of a page, for the logo in the header. Undefined when there are several. */
export function sportOf(codes: readonly string[]) {
    const sports = new Set(codes.map((code) => (code === "NHL" ? "hockey" : "football")));
    return sports.size === 1 ? [...sports][0] : undefined;
}

/** The known codes among `raw`, each once and in the order of TOURNAMENTS. */
export function tournamentCodes(raw: unknown[]): TournamentCode[] {
    return TOURNAMENT_CODES.filter((code) => raw.includes(code));
}
