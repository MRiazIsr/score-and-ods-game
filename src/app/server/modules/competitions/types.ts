interface Area {
    id: number;
    name: string;
    code: string;
    flag: string;
}

export type MatchdayTab =
    | { kind: "matchday"; matchday: number }
    | { kind: "stage"; stage: string };

export function tabKey(tab: MatchdayTab): string {
    return tab.kind === "matchday" ? `md:${tab.matchday}` : `st:${tab.stage}`;
}

export interface Competition {
    id: number;
    name: string;
    code: string;
    type: string;
    emblem: string;
    activeMatchDay: number;
    matchDays: number[];
}

interface Season {
    id: number;
    startDate: string;
    endDate: string;
    currentMatchday: number;
    winner: string | null;
}

interface Team {
    id: number;
    name: string;
    shortName: string;
    tla: string;
    crest: string;
}

interface ScoreDetail {
    home: number | null;
    away: number | null;
}

interface Score {
    winner: string | null;
    duration: string;
    fullTime: ScoreDetail;
    halfTime: ScoreDetail;
    regularTime: ScoreDetail;
    penalties: ScoreDetail | null;
}

interface Odds {
    msg: string;
}

export interface Match {
    area: Area;
    competition: Competition;
    season: Season;
    id: number;
    utcDate: string;
    status: string;
    matchday: number;
    stage: string;
    group: string | null;
    lastUpdated: string;
    homeTeam: Team;
    awayTeam: Team;
    score: Score;
    predictedScore?: PredictedScore;
    odds: Odds;
    referees: never[];
    isStarted?: boolean;// You might want to define a Referee interface if you have referee data
}

/** What the page of a match needs. An NHL game fits it too. */
export type MatchOnPage = Pick<
    Match,
    "id" | "utcDate" | "status" | "isStarted" | "matchday" | "stage" | "homeTeam" | "awayTeam" | "score" | "predictedScore"
> & { competition: Pick<Competition, "id" | "code" | "name" | "emblem"> };

interface Filters {
    season: string;
}

interface ResultSet {
    count: number;
    first: string;
    last: string;
    played: number;
}

// Main response interface
export interface MatchesResponse {
    filters: Filters;
    resultSet: ResultSet;
    competition: Competition;
    matches: Match[];
}

export interface PredictedScore {
    home: number;
    away: number;
    isPredicted: boolean;
}

// Scoreboard interfaces
export interface ScoreBoardEntry {
    userId: string;
    /** Empty in a channel league: `tag` then has the only name. */
    userName: string;
    tag: string | null;
    predictedCount: number;
    predictedDifference: number;
    predictedOutcome: number;
    points: number;
}

export type ScoreBoardPeriod = "week" | "season" | "all";

export interface ScoreBoardData {
    competitionId: number;
    competitionName: string;
    entries: ScoreBoardEntry[];
}

export interface UserPrediction {
    userId: string;
    userName: string;
    matchId: number;
    predictedHome: number;
    predictedAway: number;
    actualHome: number | null;
    actualAway: number | null;
    points: number;
}

export interface MatchResult {
    matchId: number;
    homeScore: number | null;
    awayScore: number | null;
    status: string;
}