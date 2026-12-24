import { MatchStatus } from "@prisma/client";
import { z } from "zod";
import type { NhlGameRow, NhlPeriod, NhlTeamRow } from "@/app/server/modules/nhl/types";
import { nhlWeek } from "@/app/server/services/nhlWeek";

export interface NhlSchedulePage {
    seasonStart: string;
    /** Last day of the regular season. */
    seasonEnd: string;
    playoffEnd: string;
    /** Last day of this page; empty when it has no days. */
    lastDate: string;
    /** Date of the next page with games. */
    next: string | null;
    teams: NhlTeamRow[];
    games: NhlGameRow[];
    /** Every game id in the response, also of skipped games. */
    seenIds: number[];
    /** False when games may be missing here (fewer than announced, or one without a readable id), so nothing may be concluded from an absence. */
    complete: boolean;
}

const REGULAR_SEASON = 2;
const PLAYOFFS = 3;

const DateText = z.iso.date();

const PageSchema = z.object({
    gameWeek: z.array(z.object({ date: DateText, numberOfGames: z.number().nullish(), games: z.array(z.unknown()) })),
    nextStartDate: DateText.nullish(),
    regularSeasonStartDate: DateText,
    regularSeasonEndDate: DateText,
    playoffEndDate: DateText,
});

const IdSchema = z.object({ id: z.number().int().positive(), gameType: z.number().int() });

const Text = z.object({ default: z.string().min(1) });
const Goals = z.number().int().min(0).nullish();
const TeamSchema = z.object({
    id: z.number().int(),
    commonName: Text,
    placeName: Text,
    abbrev: z.string(),
    logo: z.string(),
    score: Goals,
});
const GameSchema = z.object({
    season: z.number().int(),
    startTimeUTC: z.iso.datetime(),
    gameState: z.string(),
    gameScheduleState: z.string(),
    gameOutcome: z.object({ lastPeriodType: z.enum(["REG", "OT", "SO"]) }).nullish(),
    homeTeam: TeamSchema,
    awayTeam: TeamSchema,
});

/** Overtime ends with its first goal, and a shootout adds one goal to the winner. */
export function regulationScore(home: number, away: number, last: NhlPeriod): { home: number; away: number } {
    if (last === "REG") return { home, away };
    const tied = Math.min(home, away);
    return { home: tied, away: tied };
}

/** These win over the state of the game itself. */
const SCHEDULE_STATUS: Record<string, MatchStatus> = {
    PPD: MatchStatus.POSTPONED,
    SUSP: MatchStatus.SUSPENDED,
    CNCL: MatchStatus.CANCELED,
    TBD: MatchStatus.SCHEDULED,
};
const GAME_STATUS: Record<string, MatchStatus> = {
    FUT: MatchStatus.TIMED,
    PRE: MatchStatus.TIMED,
    LIVE: MatchStatus.IN_PLAY,
    CRIT: MatchStatus.IN_PLAY,
    OVER: MatchStatus.IN_PLAY, // the result is not official yet
    FINAL: MatchStatus.FINISHED,
    OFF: MatchStatus.FINISHED,
};

function statusOf(id: number, scheduleState: string, gameState: string): MatchStatus {
    const status = scheduleState === "OK" ? GAME_STATUS[gameState] : SCHEDULE_STATUS[scheduleState];
    if (status) return status;
    console.warn(`[nhl] game ${id}: unknown state ${scheduleState} / ${gameState}`);
    return MatchStatus.SCHEDULED;
}

const teamRow = (t: z.infer<typeof TeamSchema>): NhlTeamRow => ({
    id: t.id,
    name: `${t.placeName.default} ${t.commonName.default}`,
    shortName: t.commonName.default,
    abbrev: t.abbrev,
    logoUrl: t.logo,
});

/** Throws when the envelope is broken; skips and logs a broken game. */
export function parseSchedule(data: unknown): NhlSchedulePage {
    const page = PageSchema.parse(data);
    const seasonStart = page.regularSeasonStartDate;
    const teams = new Map<number, NhlTeamRow>();
    const games: NhlGameRow[] = [];
    const seenIds: number[] = [];
    let complete = true;

    for (const { date, numberOfGames, games: raw } of page.gameWeek) {
        if (numberOfGames !== raw.length) complete = false;
        for (const item of raw) {
            const head = IdSchema.safeParse(item);
            if (!head.success) {
                complete = false;
                console.warn(`[nhl] ${date}: a game without an id or type`);
                continue;
            }
            const { id, gameType } = head.data;
            if (gameType !== REGULAR_SEASON && gameType !== PLAYOFFS) continue;
            seenIds.push(id);

            const parsed = GameSchema.safeParse(item);
            if (!parsed.success) {
                console.warn(`[nhl] game ${id} skipped: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
                continue;
            }
            const g = parsed.data;
            const status = statusOf(id, g.gameScheduleState, g.gameState);
            const row: NhlGameRow = {
                id, season: g.season, gameType, week: nhlWeek(date, seasonStart), gameDate: date, startsAt: new Date(g.startTimeUTC), status,
                homeTeamId: g.homeTeam.id, awayTeamId: g.awayTeam.id,
                homeScore: null, awayScore: null, homeScoreReg: null, awayScoreReg: null, lastPeriod: null,
            };
            if (status === MatchStatus.FINISHED) {
                const [home, away, last] = [g.homeTeam.score, g.awayTeam.score, g.gameOutcome?.lastPeriodType];
                if (home == null || away == null || !last) {
                    console.warn(`[nhl] game ${id} skipped: finished without a result`);
                    continue;
                }
                const reg = regulationScore(home, away, last);
                Object.assign(row, { homeScore: home, awayScore: away, homeScoreReg: reg.home, awayScoreReg: reg.away, lastPeriod: last });
            }
            games.push(row);
            for (const t of [g.homeTeam, g.awayTeam]) teams.set(t.id, teamRow(t));
        }
    }

    return {
        seasonStart,
        seasonEnd: page.regularSeasonEndDate,
        playoffEnd: page.playoffEndDate,
        lastDate: page.gameWeek.at(-1)?.date ?? "",
        next: page.nextStartDate ?? null,
        teams: [...teams.values()],
        games,
        seenIds,
        complete,
    };
}
