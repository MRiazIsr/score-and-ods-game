# A channel league is a league of the site — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Telegram channel league and a league of the site are one league with one name, one table and one list of bans.

**Architecture:** `channel_leagues.id` is the id of a `private_leagues` row. The table stays one SQL query, over Telegram players and
site members together, and serves the posts, the mini app and the league page. Bans use the present `league_bans`.

**Tech Stack:** Next.js 16, next-intl, Prisma, PostgreSQL 16, bun test

**Spec:** `docs/superpowers/specs/2026-12-24-channel-shared-league-design.md`, behavior 5–22

## Global Constraints

- Points: posted games only, 3 / 2 / 1, regulation score. Top 100 and the own place. 3 channel leagues, 30 leagues for one player.
- A site member's name never starts with "@" in a post or in the mini app. The mini app gets no link to the site.
- 5000 Telegram players stay under a second. Every text in both languages; the bot and the mini app in Russian.

## Review Focus

- An account with an email and a Telegram id that is member and Telegram player: one row, not two.
- A tag such as "@ivan": no mention in a post.
- A ban while the player saves a prediction in the mini app: the player ends up outside.
- A league of the migration whose owner is in 30 leagues; its invite code must not be the public code of the mini app.
- Deleting from either page takes the other half and the pictures along.

### Task 1: One league

**Files:** `prisma/schema.prisma`, migration `20261224210000_shared_channel_league`, `privateLeagueRepository.ts`, `channelLeagueRepository.ts`, `actions/channelLeagues.ts`, tests and fixtures

**Produces:** `insertLeague(tx, ownerId, name, codes, isPublic): Promise<{ id: string } | null>`;
`channelLeagueRepository.create(): Promise<{ id: string } | "tooMany" | "tooManyLeagues">`

- [ ] Tests: both rows or none; both limits; one name from either side; delete cascades; tournaments refused; more than 100 members; the migration on a filled database.

### Task 2: One table

**Files:** `channelTableRepository.ts`, `channelPlay.ts`, `friendLeagues.ts`, `ScoreBoardTable.tsx`, tests

**Produces:** `TableRow` + `difference`, `outcome`; `TablePart` + `{ all: true }`; `AdminPlayer` + `site: boolean`

- [ ] Tests: members with a prediction of a posted game stand in the table, others do not; the same rows for all; names; one row for an account of both kinds; 5000 players.

### Task 3: Bans of Telegram players

**Files:** `privateLeagueRepository.ban`, `channelTableRepository.join`, `api/tg/league/[code]/guard.ts`, `actions/leagues.ts`, tests

- [ ] Tests: a banned Telegram player is out, gets 403 in this league only, cannot join by saving; the 10th strike blocks everywhere; lifting.

### Task 4: Pages and texts

**Files:** `league/[id]`, `channels/[id]`, `j/[code]`, `PublicLeagues.tsx`, messages

- [ ] The league page: channel block, posted games with the own prediction, table with the top 100, no tournaments. The channel page: link to the league, "Ban".
  Notices before joining and before the first save. Privacy policy.
- [ ] All checks; by eye as owner and member, phone and desktop, both languages.
