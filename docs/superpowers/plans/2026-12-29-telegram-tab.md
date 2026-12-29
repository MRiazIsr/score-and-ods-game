# The tab "Telegram" in every league — Implementation Plan (step 3 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of any league switches Telegram on and off in its tab "Telegram". There is no separate way to create a league for a channel.

**Architecture:** `channel_leagues` is the module of a league that exists already, with a flag `is_on`. What reads a league gets `channel` only while it is on,
so everything that asks "is it a channel league" stays as it is.

**Tech Stack:** Next.js 16, Prisma 7, PostgreSQL 16, bun test

**Spec:** `docs/superpowers/specs/2026-12-28-league-modules-design.md`, behavior 1, 2, 4, 5 and "Database"

## Global Constraints

- A league whose channel is connected today changes in nothing.
- The migration works with the version before it: the new column has a default, and that version writes the tournament of a posted match itself.
- Switching off loses nothing: players, predictions, ticks, posts and settings stay, and the link to the mini app works again when it is switched on.

## Review Focus

- A league switched off lets go of its channel: another league of the owner can take it.
- A binding in the bot and a switch-off at the same moment: the league does not end off with a channel.
- A stale page of a league that is on already presses "switch on": its settings and the time of the next post do not change.
- An open page of a league that was switched off meanwhile: ticks, a connect code and "post now" are refused.
- Players from Telegram stay in the table after a switch-off, once each, and the owner can still hide and ban them.
- A football match and an NHL game with the same id are posted in one league.

### Task 1: The migration

- [x] `channel_leagues.is_on BOOLEAN NOT NULL DEFAULT true`; the unique index on `(league_id, game_id)` and the default of `tournament` go.

### Task 2: The module goes on and off

**Produces:** `channelLeagueRepository.switchOn(id, ownerId, settings): Promise<boolean | "tooMany">`, `switchOff(id, ownerId): Promise<boolean>`,
`lastSettings(id, ownerId): Promise<ChannelSettings | null>`; `ChannelSettings` without the name, which belongs to the league; `LeagueInvite.wasInTelegram`;
`channelTableRepository.playerCount(id, league: TableLeague)`; the actions `switchTelegramOn` and `switchTelegramOff`.

- [x] Tests for each line of the review focus, and for the table before, during and after.
- [x] `create`, `listForOwner` and `createChannelLeague` go.

### Task 3: The tab

- [x] The owner of every league has it. Off: what it does, that only posted matches will count, a warning when the league has points, the settings, the button.
  On: the page as it is, and at its end the button that switches it off.

### Task 4: One way to a league

- [x] The button on `/league/new` and the page `/channels` go, `/channels` leads to `/leagues`. The guide tells the new way.

### Task 5: Checks

- [x] Lint, types, tests, build, both bundles, the pages in a browser.
