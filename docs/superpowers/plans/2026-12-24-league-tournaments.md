# Private Leagues in Several Tournaments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private league competes in one or more of Premier League, Champions League and NHL, and shows them as labels.

**Architecture:** A league stores tournament codes. The table of a league is built per tournament from the existing football and NHL tables and summed. A small client-safe module names the tournaments and their logos.

**Tech Stack:** Next.js 16, React 19, TypeScript, Prisma 5 + PostgreSQL 16, next-intl, bun test.

**Spec:** `docs/superpowers/specs/2026-12-24-private-leagues-design.md`, its first pull request. Pictures come second.

## Global Constraints

- No new dependency, secret or server change. Existing leagues keep their tournament. `competition_id` stays, nullable and unread.
- Only the league owner changes the tournaments. At least one is needed.
- Other pages (leaderboard, NHL table, invite rules, limits) behave as before.
- Database tests run with `DATABASE_URL` and `TEST_DATABASE_URL` both set to a `*_test` database.
- All texts in `messages/en.json` and `messages/ru.json`; link previews in the Russian `share`.

## Review Focus

1. A form sends an unknown, repeated or missing tournament → only known ones are kept; none at all is an error. (Task 1)
2. A member has points in one tournament and none in another → listed once, with the right sum. (Task 2)
3. The address asks for a tournament the league does not have → the first tab. (Task 3)
4. A tournament without a season or games yet → an empty tab, and the sum still works. (Task 2)
5. A league created before the change opens with its tournament. (Task 1)

### Task 1: Tournaments of a league

- Create `src/app/server/modules/leagues/tournaments.ts`: `TOURNAMENTS` (code → `name`, `emblem`, `competitionId | null`), `TournamentCode`, `tournamentCodes(raw: unknown[]): TournamentCode[]` (known, unique, in the order of `TOURNAMENTS`).
- Schema: `PrivateLeagueTournament` → `private_league_tournaments` (`leagueId`, `code` VarChar(8), primary key both, cascade); `PrivateLeague.competitionId` nullable. The migration copies the code of the competition for existing leagues.
- `privateLeagueRepository`: `create(ownerId, name, codes)`, `setTournaments(id, ownerId, codes): Promise<boolean>` (false when not the owner or `codes` is empty), and `tournaments` in every include.
- [ ] Tests: codes; create and read back; only the owner changes them; the copy in the migration, run on a database filled before it.
- [ ] Commit `feat(leagues): a league has several tournaments`

### Task 2: Table over several tournaments

- `scoreboardEntries.ts`: `sumEntries(boards: ScoreBoardEntry[][]): ScoreBoardEntry[]`, sorted by the same rule.
- `nhlRepository.scoreboardRows({ season?, week?, userIds? })`; no season means all seasons.
- Create `src/app/server/services/leagueBoard.ts`: `nhlEntries(period, userIds?)` (also used by `/nhl/scoreboard`), `leagueEntries(codes, period, userIds)`.
- [ ] Tests: the sum; NHL rows for members only and over all seasons; a league over football and NHL; a tournament without a season.
- [ ] Commit `feat(leagues): one table over the tournaments of a league`

### Task 3: Pages

- `TournamentLabels` (logo and name on a white plate), `TournamentPicker` (checkboxes), `LeagueAvatar` (initials for now).
- League page: a dark band with avatar, name, members, labels; tabs "All tournaments" and one per tournament when there are several; `?tournament=NHL` in the address; the page takes the colors of the chosen tournament. "Manage" gets the picker.
- New league form with the picker; labels in the list of leagues and on the invite page; the link preview names all tournaments.
- [ ] Tests for the actions: nothing ticked, unknown codes, not the owner.
- [ ] Browser: one and three tournaments, change of tournaments, invite signed out, phone and desktop, both themes and languages.
- [ ] Commit `feat(leagues): tournament labels, tabs and picker`

### Task 4: Review and release

- [ ] All checks and the build, one independent review, pull request, green CI, merge, check of the site.
