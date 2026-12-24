# League Prizes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The league owner promises prizes by the table; winners are fixed when a period closes and get cups and candies.

**Architecture:** The rules that need no storage come first, as pure functions and two SVG icons. Storage, pages and closing follow once the shared league is in `main`, because prizes belong to its league and its single table.

**Tech Stack:** TypeScript, React, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-24-league-prizes-design.md`

## Global Constraints

- Days are those of the present tables: the NHL's own date (US Eastern) for NHL games, UTC for football. A league with the NHL ends its periods by the NHL's date.
- A period is closed when it is over and all its games have a final state and points; a stuck game is waited for 48 hours.
- A season is over when its last game was more than 7 days ago and no game is planned later than that, a game without a result included; for football its end date must have passed too.
- A place from the top needs more than zero points. The place from the bottom is counted among those who take part; no candy when that place has a prize from the top.
- A shared place: equal points, exact scores, goal differences and outcomes. Written "100–200".
- No prizes from Pick The Score, no entry fees, bets and coins never lead to prizes.
- Not touched: `globals.css` tokens, league pictures, header and colors of the mini app (another session).

## Review Focus

1. A league with football and the NHL: a week must not end at UTC midnight while the Sunday NHL games are being played.
2. A postponed game must not hold a week for 48 hours; one that is never played must not hold the season for ever.
3. A season that is stored but has no finished game is not over.
4. Fewer players than the place from the bottom: no candy, no crash.
5. A place from the top with zero points gives no award and no candy either.

---

## Part 1 — before the shared league

### Task 1: Winners and the shared place

**Files:**
- Create: `src/app/server/services/leaguePrizes.ts`
- Test: `src/app/server/services/leaguePrizes.test.ts`

**Interfaces — Produces:**
- `type Prize = { text: string } & ({ from: number; to: number } | { fromBottom: number })`
- `interface Winner<T> { place: number; fromBottom: boolean; text: string; player: T }`
- `winners<T extends { points: number }>(table: T[], prizes: Prize[]): Winner<T>[]` — `table` holds only those who take part, best first. Top places in order, the bottom one last.
- `placeRange(table: Standing[], index: number): string` with `Standing = { points, exact, goalDiff, outcome }`

- [ ] Write tests: 0, 1, 2 and 100 players; a range of places; zero points; the place from the bottom (with zero points, on a prize from the top, beyond the number of players); ranges of equal players, also at both ends of the table.
- [ ] Run `bun test src/app/server/services/leaguePrizes.test.ts` — FAIL.
- [ ] Implement. Run again — PASS. Commit.

### Task 2: When a period is over

**Files:** the same two.

**Interfaces — Produces** (days are "YYYY-MM-DD"; `nhl` = the league or the season has the NHL):
- `leagueDay(now: Date, nhl: boolean): string`
- `weekOf(day: string): { from: string; to: string }`
- `periodIsOver(lastDay: string, now: Date, nhl: boolean): boolean` — from this moment the prizes of a week or of own dates are fixed.
- `periodCanClose(lastDay: string, games: { status: MatchStatus; scored: boolean }[], now: Date, nhl: boolean): boolean` — `scored`: no prediction of the game waits for points.
- `seasonIsOver(games: { status: MatchStatus; day: string }[], today: string, footballEndDate?: string | null): boolean` — omit the last one for the NHL; `null` = football with an unknown end, never over.

- [ ] Write tests: Sunday evening and night in both sports; a week over the new year; 48 hours; postponed and cancelled games; a season with a planned, a postponed and no finished game; 7 and 8 days; the football end date.
- [ ] Run — FAIL. Implement. Run — PASS. Commit.

### Task 3: Cups and candy

**Files:**
- Create: `src/app/client/components/leagues/PrizeMarks.tsx`
- Test: `src/app/client/components/leagues/PrizeMarks.test.ts`

**Interfaces — Produces:** `Cup({ place: 1 | 2 | 3; label: string; size?: number })`, `Candy({ label: string; size?: number })`. `label` is the accessible name, translated by the caller.

- [ ] Write tests with `renderToStaticMarkup`: each icon is `role="img"` with its label; each cup shows its number.
- [ ] Run — FAIL. Implement with fixed colors and a white ring around a dark outline, so that no theme hides a mark. Run — PASS.
- [ ] Render on a light, a dark and a loud background and look at them. Commit.

### Task 4: Telegram's terms

- [ ] Read https://telegram.org/tos/bot-developers after section 7.4; record in the spec, "Law and rules", what it says on contests, prizes and branding. Commit.

---

## Part 2 — after `channel_leagues.league_id` is in `origin/main`

Detailed then, against the real schema and table query. Two pull requests, the "Order of work" of the spec:

1. Tables for periods and prizes, "How to get the prize", settings in "Manage the league", tab "Prizes" in the mini app and section on the site, short table of the mini app
   (the table query gets `goalDiff` and `outcome` for `placeRange`), one more table period "from–to", new texts of the terms and the privacy policy in both languages.
2. Closing in the hourly fetcher (`periodCanClose`, `seasonIsOver`, `winners`), awards, cups and candies next to names (collected, "×2"), handing over.

To mind there: `winners` takes only those with a prediction that counts in the period. A week's channel table also lists players without one, with zero points,
so the holder of the place from the bottom must be picked from the filtered rows, not from the last row of the table.
