# NHL Predictions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A separate NHL section where players predict the regulation score of NHL games and compare points in an NHL table.

**Architecture:** The hourly fetcher gets one more step that reads the official NHL schedule into new `nhl_*` tables and awards points. Two server-rendered pages, `/nhl` and `/nhl/scoreboard`, read those tables. Only sport-neutral code is shared with football: the scoring rule, the table rows, UI components.

**Tech Stack:** Next.js 16, React 19, TypeScript, Prisma 5 + PostgreSQL 16, next-intl, zod 4, axios, bun test.

**Spec:** `docs/superpowers/specs/2026-12-24-nhl-section-design.md`. This plan is its first pull request. Bets (rules 5–13) get their own plan after this one is merged and live odds are seen (games resume on 2026-12-26).

## Global Constraints

- Branch `feat/nhl-predictions` from `origin/main` (it already has Next.js 16 and zod 4), then `bun install`. Bring the spec and this plan along.
- No new dependencies, secrets or server changes.
- Football tables, pages and numbers do not change. A failure of the NHL step never stops the football sync, or the reverse.
- Points: 3 exact, 2 goal difference, 1 outcome, 0 miss, by the **regulation** score.
- A week is Monday–Sunday by the NHL's own game date (US Eastern). Week 1 contains `regularSeasonStartDate`. Numbering goes on through the playoffs.
- Only game types 2 (regular season) and 3 (playoffs) are stored.
- NHL requests go one after another. Base URL `https://api-web.nhle.com/v1`.
- All texts exist in `messages/en.json` and `messages/ru.json`.
- Every task ends with `bun run lint && bunx tsc --noEmit && bun test` passing.
- Database tests use only a database whose name ends in `_test` (`odds_game_test` exists locally).
- Never reset a database. If `prisma migrate dev` asks for a reset, stop and use `prisma migrate dev --create-only` against a fresh database.
- A merge to `main` deploys to production.

## Review Focus

1. A Sunday evening game in the US is already Monday in UTC: it must stay in the week of its NHL date. → Task 1
2. A page opened before the start and submitted after it: the pick is refused with "the match has already started". → Task 3
3. The NHL API answers partly, with an error, or with a broken game: no game is cancelled because of it, and football still syncs. → Tasks 1, 4
4. The address holds a wrong week (`/nhl?week=abc`, `?week=999`): the page shows the current week. → Task 5
5. No games at all (first deploy before the first sync): the pages show an empty state. → Task 5

## Files

| File | Responsibility |
| --- | --- |
| `src/app/server/services/nhlWeek.ts` | Week arithmetic, pure |
| `scripts/fetcher/nhlSchedule.ts` | Validates and maps one schedule response, pure |
| `scripts/fetcher/syncNhl.ts` | Which pages to load, when, and what to do with vanished games |
| `src/app/server/services/ScoringService.ts` | + `scoredColumns`, shared by both sports |
| `src/app/server/services/scoreboardEntries.ts` | Table rows from predictions, shared by both sports |
| `src/app/server/db/repositories/nhlRepository.ts` | All queries on `nhl_*` tables |
| `src/app/server/services/nhlGames.ts` | View types and mapping for the pages |
| `src/app/actions/nhl.ts` | Saves a pick |
| `src/app/(protected)/nhl/…` | Pages, `NhlTabs`, `NhlGameCard`, `NhlGameList` |

---

### Task 1: Read one NHL schedule response

**Files:**
- Create: `src/app/server/services/nhlWeek.ts`, `scripts/fetcher/nhlSchedule.ts`
- Test: `src/app/server/services/nhlWeek.test.ts`, `scripts/fetcher/nhlSchedule.test.ts`

**Interfaces:**
- Consumes: `currentIsoWeek(now?: Date): { start: Date; end: Date }` from `isoWeek.ts` (Monday 00:00 UTC).
- Produces:

```ts
// nhlWeek.ts — dates are "YYYY-MM-DD"
export function mondayOf(date: string): string;
export function nhlWeek(gameDate: string, seasonStart: string): number;
export function nhlToday(now?: Date): string;               // the date in America/New_York
export interface NhlWeek { week: number; start: string }    // start: its Monday
/** The first week that is not over yet, or the last one. Null when there are none. */
export function pickWeek(weeks: NhlWeek[], today: string, asked?: string): NhlWeek | null;

// nhlSchedule.ts
export type NhlPeriod = "REG" | "OT" | "SO";
export interface NhlTeamRow { id: number; name: string; shortName: string; abbrev: string; logoUrl: string }
export interface NhlGameRow {
    id: number; season: number; gameType: number; week: number; gameDate: string; startsAt: Date; status: MatchStatus;
    homeTeamId: number; awayTeamId: number;
    homeScore: number | null; awayScore: number | null;          // final, only when FINISHED
    homeScoreReg: number | null; awayScoreReg: number | null;
    lastPeriod: NhlPeriod | null;
}
export interface NhlSchedulePage {
    seasonStart: string; playoffEnd: string; next: string | null;
    teams: NhlTeamRow[]; games: NhlGameRow[];
    /** Every game id in the response, also of skipped games. */
    seenIds: number[];
    /** False when a game had no readable id, so nothing may be concluded from its absence. */
    complete: boolean;
}
export function regulationScore(home: number, away: number, last: NhlPeriod): { home: number; away: number };
/** Throws when the envelope is broken; skips and logs a broken game. */
export function parseSchedule(data: unknown): NhlSchedulePage;
```

- [ ] **Step 1: Write the failing tests**

```ts
// nhlWeek.test.ts
const START = "2026-09-29"; // a Tuesday
test.each([["2026-09-29", 1], ["2026-10-04", 1], ["2026-10-05", 2], ["2026-12-26", 13], ["2026-12-31", 14], ["2027-01-01", 14]])(
    "%s is in week %i", (date, week) => expect(nhlWeek(date, START)).toBe(week));
test("the day changes at midnight in New York", () => {
    expect(nhlToday(new Date("2026-12-28T04:59:00Z"))).toBe("2026-12-27");
    expect(nhlToday(new Date("2026-12-28T05:00:00Z"))).toBe("2026-12-28");
});
const weeks = [{ week: 13, start: "2026-12-21" }, { week: 14, start: "2026-12-28" }, { week: 16, start: "2027-01-11" }];
test("opens on the current week, the next one in a break, the last one after the season", () => {
    expect(pickWeek(weeks, "2026-12-27")?.week).toBe(13);
    expect(pickWeek(weeks, "2027-01-05")?.week).toBe(16);
    expect(pickWeek(weeks, "2027-07-01")?.week).toBe(16);
    expect(pickWeek([], "2027-07-01")).toBeNull();
});
test("a week from the address is used only when it exists", () => {
    expect(pickWeek(weeks, "2026-12-27", "14")?.week).toBe(14);
    for (const asked of ["abc", "999", "", "-1"]) expect(pickWeek(weeks, "2026-12-27", asked)?.week).toBe(13);
});
```

In `nhlSchedule.test.ts` a helper `game(over)` builds a game in the shape of the real response, and `page(games, date)` its envelope:
`{ gameWeek: [{ date, games }], nextStartDate, regularSeasonStartDate: "2026-09-29", playoffEndDate: "2027-06-10" }`. A game:
`{ id, season: 20262027, gameType: 2, startTimeUTC, gameState, gameScheduleState, gameOutcome: { lastPeriodType }, homeTeam, awayTeam }`, a team:
`{ id, commonName: { default }, placeName: { default }, abbrev, logo, score }`. Tests and their assertions:

```ts
test("regulation score", () => {
    expect(regulationScore(5, 2, "REG")).toEqual({ home: 5, away: 2 });
    expect(regulationScore(4, 3, "OT")).toEqual({ home: 3, away: 3 });
    expect(regulationScore(1, 2, "SO")).toEqual({ home: 1, away: 1 });
});
test("a finished overtime game keeps both scores", …);      // 4:3 OT → homeScore 4, awayScore 3, homeScoreReg 3, awayScoreReg 3, lastPeriod "OT", status FINISHED
test("a Sunday night game stays in the week of its NHL date", …); // date "2026-12-27", startTimeUTC "2026-12-28T01:00:00Z" → week 13, gameDate "2026-12-27"
test("a team name is place + common name", …);               // { name: "New York Islanders", shortName: "Islanders", abbrev: "NYI" }
test("status", …);                                            // table below; a score of a game that is not FINISHED is stored as null
test("preseason and all-star games are ignored", …);         // gameType 1 and 4 → not in games, not in teams
test("a broken game is skipped, but counts as seen", …);     // OFF without a score, and a game without startTimeUTC → games [], seenIds has both ids, complete true
test("a game without an id makes the page incomplete", …);   // complete false
test("a broken envelope throws", …);                         // parseSchedule({}) and parseSchedule("<html>") throw
```

| gameScheduleState | gameState | status |
| --- | --- | --- |
| `PPD` / `SUSP` / `CNCL` | any | `POSTPONED` / `SUSPENDED` / `CANCELED` |
| `TBD` | `FUT` | `SCHEDULED` |
| `OK` | `FUT`, `PRE` | `TIMED` |
| `OK` | `LIVE`, `CRIT`, `OVER` | `IN_PLAY` |
| `OK` | `FINAL`, `OFF` | `FINISHED` |
| anything else | | `SCHEDULED`, with one `console.warn` naming the game and the value |

- [ ] **Step 2: Run them.** `bun test nhlWeek nhlSchedule` → FAIL, modules not found.
- [ ] **Step 3: Implement both files.** zod for the envelope (`gameWeek[].date`, `gameWeek[].games: unknown[]`, `nextStartDate` nullish, the two dates) and, separately, per game with `safeParse`. A `FINISHED` game without both scores or `lastPeriodType` is a broken game.
- [ ] **Step 4: Run them again** → PASS.
- [ ] **Step 5: Commit** `feat(nhl): read the NHL schedule`

### Task 2: Share the scoring code

**Files:**
- Modify: `src/app/server/services/ScoringService.ts`, `src/app/server/db/repositories/predictionRepository.ts` (`reconcilePointsForFinishedMatch`), `src/app/server/services/auth/CompetitionsService.ts` (`getScoreBoardData`), `src/app/client/components/ui/ScoreBoardTable.tsx` (props)
- Create: `src/app/server/services/scoreboardEntries.ts`
- Test: `src/app/server/services/ScoringService.test.ts`, `src/app/server/services/scoreboardEntries.test.ts`

**Interfaces:**
- Produces:

```ts
// ScoringService.ts
export interface ScoredPrediction {
    homeScore: number; awayScore: number; pointsAwarded: number | null;
    scoredActualHome: number | null; scoredActualAway: number | null; rulesVersion: number | null;
}
/** Columns to write for a finished match, or null when the stored points are up to date. */
export function scoredColumns(p: ScoredPrediction, actual: ScoreTuple, now: Date, rulesVersion?: number):
    { pointsAwarded: number; pointsRule: PointBreakdown; scoredActualHome: number; scoredActualAway: number; rulesVersion: number; scoredAt: Date } | null;

// scoreboardEntries.ts
export interface ScoreboardRow { userId: string; predicted: ScoreTuple; actual: ScoreTuple; pointsAwarded: number | null }
export function scoreboardEntries(rows: ScoreboardRow[], users: { id: string; username: string; tag: string | null }[]): ScoreBoardEntry[];
```

- `ScoreBoardTable` takes `data: Pick<ScoreBoardData, "entries">`.

- [ ] **Step 1: Write the failing tests**

```ts
const p = { homeScore: 2, awayScore: 2, pointsAwarded: null, scoredActualHome: null, scoredActualAway: null, rulesVersion: null };
const now = new Date("2026-12-27T06:00:00Z");
test("scores a new prediction, leaves a scored one, and scores again after a correction", () => {
    const first = scoredColumns(p, { home: 3, away: 3 }, now)!;
    expect(first).toEqual({ pointsAwarded: 2, pointsRule: "goalDiff", scoredActualHome: 3, scoredActualAway: 3, rulesVersion: RULES_VERSION, scoredAt: now });
    expect(scoredColumns({ ...p, ...first }, { home: 3, away: 3 }, now)).toBeNull();
    expect(scoredColumns({ ...p, ...first }, { home: 2, away: 2 }, now)?.pointsAwarded).toBe(3);
    expect(scoredColumns({ ...p, ...first }, { home: 3, away: 3 }, now, RULES_VERSION + 1)).not.toBeNull();
});
```

`scoreboardEntries`: users without rows come with zeros; equal points are ordered by exact, then difference, then outcome counts; `pointsAwarded: null` is counted live; a row of an unknown user is dropped.

- [ ] **Step 2: Run them** → FAIL.
- [ ] **Step 3: Move the code.** The bodies are the existing ones from `reconcilePointsForFinishedMatch` and `getScoreBoardData`; both call sites use the new functions. The football results do not change.
- [ ] **Step 4: Run `bun test`** → PASS, with no edits to existing tests. Also run the football database tests: `TEST_DATABASE_URL=postgresql://…/odds_game_test bun test .db.`
- [ ] **Step 5: Commit** `refactor(scoring): share scoring and table rows`

### Task 3: Tables and queries

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_nhl_predictions/migration.sql` (generated), `src/app/server/db/repositories/nhlRepository.ts`
- Test: `src/app/server/db/repositories/nhlRepository.db.test.ts` (set up like `betRepository.db.test.ts`)

**Interfaces:**
- Consumes: `NhlGameRow`, `NhlTeamRow`, `NhlWeek`, `scoredColumns`, `ScoreboardRow`.
- Produces:

```ts
export type NhlGameWithPick = NhlGame & { homeTeam: NhlTeam; awayTeam: NhlTeam; predictions: NhlPrediction[] };
export const isNhlGameOpen: (g: { status: MatchStatus; startsAt: Date }, now?: Date) => boolean; // SCHEDULED or TIMED, and in the future
export const nhlRepository = {
    currentSeason(): Promise<number | null>,                               // the highest one stored
    /** Time of the oldest sync among the games of the season that are not CANCELED. */
    oldestSync(season: number): Promise<Date | null>,
    save(teams: NhlTeamRow[], games: NhlGameRow[], now?: Date): Promise<void>,
    /** Cancels games of the season that have not started (SCHEDULED, TIMED, POSTPONED) and are not in `seenIds`. */
    cancelMissing(season: number, seenIds: number[]): Promise<number>,
    scoreFinished(season: number, now?: Date): Promise<number>,             // number of predictions written
    weeks(season: number): Promise<NhlWeek[]>,                              // ordered
    findWeek(season: number, week: number, userId: string): Promise<NhlGameWithPick[]>, // by start, then id; only this user's prediction
    savePrediction(userId: string, gameId: number, home: number, away: number, now?: Date): Promise<"saved" | "closed" | "unknown">,
    scoreboardRows(season: number, week?: number): Promise<ScoreboardRow[]>, // FINISHED games, users not banned or deleted
};
```

Models (snake_case columns with `@map`, as in the rest of the schema):

- `NhlTeam` → `nhl_teams`: `id Int @id`, `name` VarChar(128), `shortName` VarChar(64), `abbrev` VarChar(8), `logoUrl`.
- `NhlGame` → `nhl_games`: `id Int @id`, `season Int`, `gameType Int`, `week Int`, `gameDate @db.Date`, `startsAt`, `status MatchStatus`, team ids with relations, the four nullable scores, `lastPeriod` VarChar(8)?, `syncedAt`, `createdAt`, `updatedAt`. Indexes: `[season, week]`, `[status]`.
- `NhlPrediction` → `nhl_predictions`: the columns, unique key and cascades of `UserPrediction`, with `gameId`. Add `nhlPredictions` to `User`.

- [ ] **Step 1: Schema and migration.** `bunx prisma migrate dev --name nhl_predictions`. Expected: the SQL only creates the three tables with their keys, and changes no existing table. Apply it to the test database with `DATABASE_URL=…/odds_game_test bunx prisma migrate deploy`.
- [ ] **Step 2: Write the failing database tests**

```ts
test("saving the same games twice changes nothing but the sync time", …);          // row count and scores equal
test("a pick is saved and changed until the start", …);                            // "saved", "saved"; one row, last score
test("a pick is refused once the start time has come, whatever the status says", …);// TIMED, now === startsAt → "closed", no row
test("a pick is refused for a finished, cancelled or postponed game", …);           // "closed"
test("a pick for an unknown game is refused", …);                                   // "unknown"
test("overtime counts as a draw", …);               // final 4:3 OT, reg 3:3, pick 2:2 → 2 points; pick 4:3 → 0
test("points follow a corrected score, and a second run writes nothing", …);        // scoreFinished → 1, 0, then 1 after the correction
test("only games that have not started are cancelled", …);  // missing TIMED → CANCELED; missing FINISHED and IN_PLAY stay; a seen one stays; another season stays
test("a cancelled game that returns is restored", …);                               // save() again → TIMED
test("a week shows only the player's own pick", …);
test("the table skips banned and deleted players", …);
```

- [ ] **Step 3: Run them** with `TEST_DATABASE_URL` → FAIL.
- [ ] **Step 4: Implement the repository.** `scoreFinished` loads the predictions of the season's finished games with their regulation score and applies `scoredColumns`. Mark it: `// shortcut: re-reads every scored prediction of the season each hour, filter in SQL once that gets slow.`
- [ ] **Step 5: Run them again** → PASS.
- [ ] **Step 6: Commit** `feat(nhl): tables for games and predictions`

### Task 4: Sync

**Files:**
- Create: `scripts/fetcher/syncNhl.ts`
- Modify: `scripts/fetcher/index.ts`, `README.md` (section Fetcher, data source)
- Test: `scripts/fetcher/syncNhl.test.ts`

**Interfaces:**
- Consumes: `parseSchedule`, `nhlToday`, `nhlRepository`.
- Produces:

```ts
export type GetSchedule = (date: string) => Promise<unknown>;      // GET /schedule/{date}
type Store = Pick<typeof nhlRepository, "currentSeason" | "oldestSync" | "save" | "cancelMissing" | "scoreFinished">;
export async function syncNhl(get: GetSchedule, store?: Store, now?: Date): Promise<void>;
export const getNhlSchedule: GetSchedule;                          // axios, 30 s timeout
```

Behaviour:

1. **Hourly:** load the pages of today − 7, today, today + 7 (New York dates) and save them.
2. **Whole season**, instead of the hourly pages, when no season is stored or `oldestSync` is more than 24 hours old: load today's page, start at its `seasonStart`, follow `next`
   until it is null or later than `playoffEnd`. (`nextStartDate` is null while the playoffs are not scheduled, and in June it already points to the next season.)
   Load all pages first, then save.
3. `cancelMissing` runs only after a whole-season load in which every page parsed and was `complete`, and at least one game was found. It gets the season of the loaded games and all `seenIds`.
4. `scoreFinished` runs last, for the current season.
5. A `next` that is not later than the current page's date throws, so a strange answer cannot loop forever.

- [ ] **Step 1: Write the failing tests** with a fake `get` and a fake store that records calls:

```ts
test("an hourly run loads three pages and cancels nothing", …);   // now 2026-12-26T12:00Z → ["2026-12-19", "2026-12-26", "2027-01-02"], cancelMissing not called
test("the first run loads the whole season", …);                   // follows next, stops at null; cancelMissing called with all seen ids
test("the walk stops before the next season", …);                  // next "2026-09-16" > playoffEnd "2026-06-15" → not requested
test("a season synced more than 24 hours ago is loaded again", …);
test("a failed page saves and cancels nothing", …);                // get rejects on the 2nd page → syncNhl rejects, save and cancelMissing not called
test("an incomplete page cancels nothing", …);                     // complete false → save called, cancelMissing not called
test("a season without games cancels nothing", …);
test("a next date that does not move on is refused", …);           // rejects
```

- [ ] **Step 2: Run them** → FAIL.
- [ ] **Step 3: Implement**, and call it in `index.ts` after the football bets step in its own `try/catch`, like the others: `failures++` and `console.error("[fetcher] nhl failed:", describeError(e))`. Log one line: pages, games, cancelled, scored.
- [ ] **Step 4: Run them again** → PASS. Then `bun run fetcher:build` → builds.
- [ ] **Step 5: Run it for real** against the local development database, NHL step only: a throwaway script outside the repository that calls `syncNhl(getNhlSchedule)`. Expected: 1344 games of season 20262027 and 32 teams; every finished `OT` or `SO` game has equal regulation scores. A second run loads three pages.
- [ ] **Step 6: Commit** `feat(nhl): sync the schedule and award points`

### Task 5: Games page

**Files:**
- Create: `src/app/server/services/nhlGames.ts`, `src/app/actions/nhl.ts`, and in `src/app/(protected)/nhl/`: `page.tsx`, `NhlTabs.tsx`, `NhlGameList.tsx`, `NhlGameCard.tsx`
- Modify: `src/app/(protected)/header.tsx` (`useNavItems`), `src/proxy.ts` (matcher `"/nhl/:path*"`), `messages/en.json`, `messages/ru.json`
- Test: `src/app/server/services/nhlGames.test.ts`, `src/app/actions/nhl.test.ts` (set up like `matches.test.ts`)

**Interfaces:**
- Consumes: `nhlRepository`, `isNhlGameOpen`, `pickWeek`, `nhlToday`, `calculatePoints`.
- Produces:

```ts
// nhlGames.ts
export interface NhlGameView {
    id: number; startsAt: string; status: MatchStatus; open: boolean;
    home: { name: string; logo: string }; away: { name: string; logo: string };   // name = short name
    regulation: { home: number; away: number } | null;                             // only when finished
    final: { home: number; away: number; by: "OT" | "SO" } | null;                 // only when it differs from regulation
    pick: { home: number; away: number } | null;
    points: number | null;                                                         // only with a pick and a result
}
export function toNhlGameView(game: NhlGameWithPick, now?: Date): NhlGameView;
// actions/nhl.ts
export async function saveNhlPick(prev: SaveState, formData: FormData): Promise<{ success: boolean; message: string }>; // fields gameId, homeScore, awayScore
// NhlTabs.tsx
export function NhlTabs({ active }: { active: "games" | "scoreboard" }): JSX.Element; // links /nhl and /nhl/scoreboard
```

- [ ] **Step 1: Write the failing tests**

```ts
test("an overtime game shows both scores", …);     // regulation 3:3, final { home: 4, away: 3, by: "OT" }, pick 2:2 → points 2
test("a regulation game has no second score", …);  // final null
test("a live or upcoming game has no result", …);  // regulation, final, points null
// action
test("refuses a signed-out player, a bad score and a started game", …);
// → messages match.save.signIn; match.save.invalid for "", "100", "-1", "1.5"; match.save.started for "closed"; match.save.failed for "unknown"
```

- [ ] **Step 2: Run them** → FAIL.
- [ ] **Step 3: Implement the view and the action.** Texts of the action are the existing `match.save.*`. A score is a whole number from 0 to 99. After a save: `revalidatePath("/nhl")`.
- [ ] **Step 4: Run them again** → PASS.
- [ ] **Step 5: Build the page.** Server component: `requireUser`, `searchParams.week`, `pickWeek`, `findWeek`. `PageHead` with the title, `NhlTabs`, then the week bar: previous and next week as links `/nhl?week=N` to the neighbours in `weeks` (absent at the ends), between them "Week 13 · 21–27 Dec" (`Intl.DateTimeFormat(...).formatRange` in UTC, on the server). No weeks → `EmptyState`.
  `NhlGameList` groups the cards by day in the player's time zone (`useHydrated`, UTC before it, as `LocalTime` does).
  `NhlGameCard`: logos and short names, start time; when `open` — `CompactScoreInput` and a save button, with the same "save / edit" behaviour and focus handling as `MatchCardCompact`; when finished — the regulation score, under it the final one, the pick and its points; otherwise a `Chip` with the state.
- [ ] **Step 6: Navigation and texts.** Fifth nav item `{ href: "/nhl", Icon: Snowflake }`. New keys, same structure in both files:

| Key | en | ru |
| --- | --- | --- |
| `nav.nhl` | NHL | NHL |
| `nhl.label` | Hockey | Хоккей |
| `nhl.heading` | NHL score predictions | Прогнозы на счёт NHL |
| `nhl.subheading` | Regulation time counts: a 4–3 overtime win is a 3–3 draw. | Считается основное время: победа 4–3 в овертайме — это ничья 3–3. |
| `nhl.tab.games` / `nhl.tab.scoreboard` | Games / Table | Матчи / Таблица |
| `nhl.week` | Week {week} · {dates} | Неделя {week} · {dates} |
| `nhl.previousWeek` / `nhl.nextWeek` | Previous week / Next week | Предыдущая неделя / Следующая неделя |
| `nhl.noGames` | The NHL schedule is not loaded yet. | Расписание NHL ещё не загружено. |
| `nhl.final.OT` / `nhl.final.SO` | {home}–{away} in overtime / {home}–{away} after a shootout | {home}–{away} в овертайме / {home}–{away} по буллитам |
| `nhl.state.POSTPONED` / `SUSPENDED` / `CANCELED` | Postponed / Suspended / Cancelled | Перенесён / Прерван / Отменён |

  A live game uses `match.live`, a game past its start but not yet synced uses `match.liveResultPending`.
- [ ] **Step 7: Check in the browser** (dev server, local data from Task 4): save, edit and reload a pick; an overtime game; a week change and back; `/nhl?week=abc`; signed out → sign-in → back to `/nhl`; both languages; 375 px and desktop; light and dark theme; no console errors; the logos load.
- [ ] **Step 8: Commit** `feat(nhl): games page with predictions`

### Task 6: Table page and the way in

**Files:**
- Create: `src/app/(protected)/nhl/scoreboard/page.tsx`
- Modify: `src/app/client/components/stadium/SportToggle.tsx`, `src/app/(protected)/leagues/leaguesClient.tsx`, `messages/en.json`, `messages/ru.json` (terms, the sentence naming football-data.org)

**Interfaces:**
- Consumes: `nhlRepository.scoreboardRows`, `scoreboardEntries`, `userRepository.findAllForLeaderboard()`, `ScoreBoardTable`, `NhlTabs`.
- Produces: `SportToggle` without props: football is the current item, hockey is a link to `/nhl`. The `sport` state in `leaguesClient.tsx` and the "soon" badge go away; delete `common.soon` and `common.comingSoon` if nothing else uses them.

- [ ] **Step 1: Build the page.** Server component. `?period=week` or `season` (default, also for any other value) as two links styled like `Segmented`. "This week" is the week with `start === mondayOf(nhlToday())`; when there is none, pass no rows to `scoreboardEntries` (calling `scoreboardRows` without a week would show the whole season). No season stored → `EmptyState` with `nhl.noGames`.
- [ ] **Step 2: Change `SportToggle`** and its only use.
- [ ] **Step 3: Terms.** en: "Football fixtures and results come from football-data.org, NHL ones from the NHL, odds from The Odds API." ru: «Футбольное расписание и результаты приходят от football-data.org, данные NHL — от NHL, коэффициенты — от The Odds API.» The rest of the paragraph stays.
- [ ] **Step 4: Check in the browser.** Points of a finished game appear in the table for both periods. Football pages (dashboard, leagues, leaderboard, bets) look and count as before. Both languages, phone and desktop.
- [ ] **Step 5: Commit** `feat(nhl): predictions table`

### Task 7: Pull request

- [ ] **Step 1:** Run everything once more: `bun run lint`, `bunx tsc --noEmit`, `bun test`, the database tests, `bun run build`, `bun run fetcher:build`.
- [ ] **Step 2:** Review the whole branch against the spec, and fix what is found.
- [ ] **Step 3:** Push, open the pull request, wait for green CI. The owner's standing rule for own pull requests with green CI is to merge at once.
- [ ] **Step 4:** After the deploy: `/api/health` answers, the next fetcher run logs the NHL line, `/nhl` shows the current week. Reads only on the server.
