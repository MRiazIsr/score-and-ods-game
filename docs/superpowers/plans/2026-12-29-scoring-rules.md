# Rules of a league — Implementation Plan (step 4 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a league can change what a prediction earns. Without a change our rules count, 3 / 2 / 1.

**Architecture:** `modules/scoring` has one contract, `ScoringRules`, and an adapter for each set of rules: `standardRules` (ours, the default) and `ownRules` (the points of
the owner). Every read of a league gives its adapter as `rules`, and the table, the prizes, the posts, the mini app and the widget count with it alone.

**Tech Stack:** Next.js 16, Prisma 7, PostgreSQL 16, bun test

**Spec:** `docs/superpowers/specs/2026-12-28-league-modules-design.md`, `modules/scoring` and "Database". The owner on 2026-12-29: the rules can be changed, but by default ours
count, and an adapter is responsible for them.

## Global Constraints

- A league that changes nothing keeps its table to the point: the default adapter reads the stored `points_awarded`.
- The tables of the whole site, the pages of the matches and the home page always use our rules.
- A rule sees the prediction and the score only, so it is the same for every sport.
- The migration works with the version before it: one new column that can be NULL.
- `modules/scoring/standard.ts` is used in the browser and imports no Prisma.

## Review Focus

- The points of one match and those of the table come from two calculations (TypeScript and SQL): they must agree for every prediction and score.
- A match without points yet: it adds nothing, and the results post still waits for it.
- A stored value that is broken or of a module that is gone: our rules count, the page opens.
- Somebody sends other values than the form: fractions, negative or huge numbers, more for the outcome than for the exact score.
- The rules change while a prize is running: the table and the prize agree at once, prizes that were given stay.

### Task 1: The module and the column

**Produces:** `ScoringRules { points: RulePoints; score(pick, actual): number; sql: Prisma.Sql }`, `standardRules`, `ownRules(points)`, `rulesOf(stored): ScoringRules`,
`OwnRules` (zod); `private_leagues.scoring JSONB NULL`, NULL: ours. `services/ScoringService.ts` moves to `modules/scoring/standard.ts`.

- [x] Test: for every prediction and score from 0:0 to 4:4 `score` and `sql` give the same; ours give 3 / 2 / 1; a broken value gives ours.

### Task 2: A league counts by its rules

`TableLeague`, `Channel`, `LeagueInvite`, `PrizeLeague` and `WidgetLeague` get `rules`. It is required, so a place that forgets it does not compile.

- [x] Tests: the table, a prize, the results post, a match in the mini app and in the widget with own points; the same league without them.

### Task 3: The owner changes them, the players see them

`setLeagueRules(id, points | null)`; a block in "Manage the league"; the rules under the table, in the invite, and in the tab "Rules" of the mini app and the widget.

- [x] Tests of the action: the owner, a stranger, values the form does not send, the table is counted anew at once.

### Task 4: Checks

- [x] Lint, types, tests, build, both bundles, the pages in a browser.
