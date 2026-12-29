# Telegram for every sport — Implementation Plan (step 2 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A channel posts and counts the matches of every tournament its league has.

**Architecture:** The files `channel*` move to `modules/telegram`, which knows matches only through `modules/matches`. A posted match is stored with the code of
its tournament. The tables and games that the site, the widget and the mini app share are in `modules/leagues/view`.

**Tech Stack:** Next.js 16, Prisma 7, PostgreSQL 16, bun test

**Spec:** `docs/superpowers/specs/2026-12-28-league-modules-design.md`, behavior 3–4 and "Database"

## Global Constraints

- A channel with the NHL alone changes in nothing: the same posts to the letter, the same table, the same games in the mini app. Only its rules now also name extra time and penalties.
- The migration works with the version before it: that one inserts with `ON CONFLICT (league_id, game_id)`.
- No `next` or `next-intl/server` in what the script of the posts imports.
- The mini app stays as fast as it is: 480 visits a minute.

## Review Focus

- The tournaments change after the time of a post: nothing goes out by surprise, as after a change of the mode.
- A tournament leaves the league: its posted matches leave the table and the mini app, and come back with it.
- A football match with extra time and penalties: the score of 90 minutes counts, the post shows the rest.
- A post with several tournaments, one of them over midnight: every match stands under its tournament and its day.
- A break of several weeks in a league: the owner still sees the next matches to tick.

### Task 1: The files move, nothing changes

`services/channel{Bot,Plan,Posting,Schedule,Texts}.ts` → `modules/telegram/{bot,plan,posting,schedule,texts}.ts`; `server/telegram/*` → `modules/telegram/*`;
`services/channelPlay.ts` → `modules/telegram/play.ts` (mini app) and `modules/leagues/view.ts` (tables and games shared by all).

- [x] All tests pass with changed imports only.

### Task 2: The migration

- [x] `channel_league_games`: `tournament VARCHAR(8) NOT NULL DEFAULT 'NHL'`, primary key `(league_id, tournament, game_id)`, a unique index on `(league_id, game_id)` for
  the version before, no foreign key to `nhl_games`. The next release drops the index.

### Task 3: The channel on the common layer

**Produces:** `Channel = ChannelLeague & { tournaments: TournamentCode[] }` from every read of `channelLeagueRepository`;
`MatchSource.find` with `{ since, until? }`; `channelPostRepository.openMatches | postedMatches | postedOn | claimMatches | release` on `MatchView`.

- [x] Tests: a post, a results post, ticks, the mini app and the table with football, and with football and the NHL together.
- [x] Ticks: of each tournament the first two weeks with matches from this one on.
- [x] Texts: one tournament is in the title, several get their own blocks.

### Task 4: The league chooses its tournaments

- [x] `setTournaments` works for a channel league and moves `active_from`; the form of a channel league has the tournaments; the league page has the filter.
- [x] No text of the channel says "NHL" where it means every match.

### Task 5: Checks

- [x] Lint, types, tests, build, both bundles. The posts, the table and the mini app of NHL channels against `main` on random data, with the time they take.
