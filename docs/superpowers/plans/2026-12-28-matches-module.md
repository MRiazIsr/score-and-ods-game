# modules/matches and one league table — Implementation Plan (step 1 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One layer of matches for all sports and one calculation of a league's table, with nothing changed on the site.

**Architecture:** `modules/matches` has a contract and an adapter for football and for hockey. `modules/leagues/table` builds every league table on it
and replaces the calculations in `channelTableRepository`, `leagueBoard` and `prizeRepository`.

**Tech Stack:** Next.js 16, Prisma 7, PostgreSQL 16, bun test

**Spec:** `docs/superpowers/specs/2026-12-28-league-modules-design.md`

## Global Constraints

- No visible change: the same places, points, names and order in every table. No migration.
- The ids in the widget and the mini app stay as they are: football is negative.
- `modules/matches` and `modules/leagues/table` are in the fetcher's bundle: no `next`, no `next-intl` in them.
- 5000 players stay under a second.

## Review Focus

- A league with the NHL and football on Sunday night: its day is the NHL's until 05:00 UTC.
- A channel league in a week without posted games' matches: the table is empty, not a list of zeros.
- A player who joins a league sees themself in the table at once, although it is now kept for 30 seconds.
- Hidden players: in no table, but on top of the admin's list, with their points.
- A league with a tournament that has no season loaded: zeros, no error.

### Task 1: The calendar of a tournament

**Files:** `modules/leagues/tournaments.ts`, `services/leaguePrizes.ts`, `services/prizes.ts`, `services/prizeClosing.ts`, `services/leaguePrizes.test.ts`

**Produces:** `TOURNAMENTS[code].timeZone: "UTC" | "America/New_York"`; `leagueDay(now: Date, codes: readonly TournamentCode[]): string`, the earliest
of their days; `periodIsOver` and `periodCanClose` take `codes` instead of `nhl: boolean`.

- [ ] Test: `leagueDay(new Date("2026-12-28T03:00:00Z"), ["PL", "NHL"])` is `"2026-12-27"`, for `["PL"]` and for `[]` `"2026-12-28"`. The other tests get codes instead of booleans.

### Task 2: modules/matches

**Files:** create `modules/matches/{types,football,hockey,index}.ts`; modify `services/widgetPlay.ts`, `services/channelPlay.ts`, `services/widgetGames.test.ts`

**Produces:** `matchesOf(code): MatchSource` with `find`, `save`, `currentSeason`, `seasonEnd`, `seasonMatches`, `sql`; `wireId(match)`, `fromWire(id)`;
`toLeagueGame(match: MatchView, lang)`

- [ ] Tests: `widgetGames.test.ts` keeps its expected values and calls `toLeagueGame(footballMatch(…))`; `fromWire(wireId(m))` gives the match back for both sports.

### Task 3: One table

**Files:** create `modules/leagues/table.ts`; modify `prizeRepository.ts`, `channelTableRepository.ts`, `channelPlay.ts`, `channelPosting.ts`, `leagueBoard.ts`,
`scoreboardEntries.ts`, `league/[id]/page.tsx`, `actions/leagues.ts`

**Produces:** `leagueTables.table(leagueId, league, parts, { postedOn?, withHidden? }): Promise<TableRow[]>`, `leagueTables.parts(league, period, now, only?): Promise<LeaguePart[]>`

- [ ] Before the old calculations go: write the places that `leagueEntries` and `channelTableRepository.table` give now into the tests as values.
- [ ] Remove `channelTableRepository.table`, `ranked`, `tablePart`, `leagueEntries`, `sumEntries`.
- [ ] Forget the kept table when somebody joins and when the tournaments change.

### Task 4: Checks

- [ ] Lint, types, all tests, `next build`, both bundles (`fetcher:build`, `channel-posts:build`), the league page by eye against `main`.
