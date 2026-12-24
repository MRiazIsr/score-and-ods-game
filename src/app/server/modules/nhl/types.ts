import type { MatchStatus } from "@prisma/client";

/** How a game ended: in regulation, in overtime or in a shootout. */
export type NhlPeriod = "REG" | "OT" | "SO";

export interface NhlTeamRow {
    id: number;
    name: string;
    shortName: string;
    abbrev: string;
    logoUrl: string;
}

export interface NhlGameRow {
    id: number;
    /** 20262027 */
    season: number;
    gameType: number;
    week: number;
    /** The NHL's own date of the game (US Eastern), "YYYY-MM-DD". */
    gameDate: string;
    startsAt: Date;
    status: MatchStatus;
    homeTeamId: number;
    awayTeamId: number;
    /** Final score, with overtime and the shootout goal. Scores are null until the game is finished. */
    homeScore: number | null;
    awayScore: number | null;
    homeScoreReg: number | null;
    awayScoreReg: number | null;
    lastPeriod: NhlPeriod | null;
}

export interface NhlWeek {
    week: number;
    /** Its Monday, "YYYY-MM-DD". */
    start: string;
}

/** Decimal odds of a game as text with two decimals. */
export interface NhlOdds {
    /** The 3-way price: regulation time. */
    home: string;
    draw: string;
    away: string;
    /** Goals over / under a line such as "6.5", with overtime. Null when it is not offered. */
    total: { line: string; over: string; under: string } | null;
}

/** One answer of the NHL: the odds of one day. */
export interface NhlOddsDay {
    /** The NHL's own date, "YYYY-MM-DD". */
    date: string;
    /** When the prices were made, if the answer says it. */
    updatedAt: Date | null;
    /** By game id. */
    odds: Map<number, NhlOdds>;
}
