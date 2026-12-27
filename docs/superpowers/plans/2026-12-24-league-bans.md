# Bans in leagues and strikes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a league can keep a player out for good, and 10 such bans by different people block the account.

**Architecture:** One table `league_bans`; strikes are counted from it. The ban, the removal and the site ban are one transaction in
`privateLeagueRepository`, under the same lock on the player that joining takes.

**Tech Stack:** Next.js 16, next-intl, Prisma, PostgreSQL, bun test

**Spec:** `docs/superpowers/specs/2026-12-24-league-bans-design.md`. Bans of Telegram players come with the shared channel league.

## Global Constraints

- 10 strikes; one league owner gives a player at most one strike. An administrator is never banned by strikes.
- A strike survives the deletion of the league. Only a member can be banned, never the owner.
- Every text in `messages/ru.json` and `messages/en.json`.

## Review Focus

- Two owners who ban each other at the same moment: no deadlock. The lock is `FOR NO KEY UPDATE`, because the new row refers to the other player.
- A ban while the player is joining: the player ends up outside.
- A second click on "Ban", or a ban of somebody who has left: refused, no second strike.
- A player whose site ban the administrator lifted: the strikes stay, the next ban blocks again.
- Lifting one of two bans by the same owner: the strike stays.

### Task 1: Table and repository

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261224200000_league_bans/migration.sql`, `privateLeagueRepository.ts`, its `.db.test.ts`

**Produces:** `ban(id, ownerId, userId): Promise<boolean>`, `unban(id, ownerId, userId): Promise<boolean>`,
`bans(id, ownerId): Promise<{ userId: string; name: string }[]>`, `STRIKES = 10`, and the reason `"banned"` in `JoinResult`.

- [ ] Tests first, see "Verification" of the spec and "Review Focus". They fail: no `ban`.
- [ ] Table and methods; `joinWhere` refuses, `findPublic` leaves the league out. Tests pass, `prisma migrate diff` finds no difference.

### Task 2: Actions and page

**Files:** `src/app/actions/leagues.ts` and its test, `league/[id]/page.tsx`, `LeagueClient.tsx`, both messages, `deploy/README.md`

**Produces:** `banLeagueMember(id, userId)`, `unbanLeagueMember(id, userId)`, both `Promise<LeagueActionState>`

- [ ] Tests first: the owner's call reaches the repository, a refusal and a bad id give `notAllowed`, a banned player who joins gets `banned`.
- [ ] Buttons "Ban" and the list of banned players with "Lift the ban", for the owner only. Terms, privacy policy, how the administrator lifts a site ban.
- [ ] All tests, types, lint; by eye as owner and as the banned player, phone and desktop, both languages.
