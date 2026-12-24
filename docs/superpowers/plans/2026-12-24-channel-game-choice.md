# Choosing the games of a channel league — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin of a channel league sees where to choose the games right after creating it, before a channel is connected.

**Architecture:** The block "Games" of `/channels/[id]` is always there. One new server action switches the mode through the present
`channelLeagueRepository.saveSettings`, which already moves the start of the posts when the mode changes.

**Tech Stack:** Next.js 16, next-intl, Prisma, bun test

**Spec:** `docs/superpowers/specs/2026-12-24-channel-shared-league-design.md`, behavior 1–4

## Global Constraints

- No change of the database. Nothing is posted at the moment of connecting or of switching the mode.
- Every text in `messages/ru.json` and `messages/en.json`.

## Review Focus

- The form "Settings" after a switch in the block "Games": it must show the new mode, or saving another setting would switch it back.
- A connected league switched to "Selected" without ticks: the page must say that nothing goes out.
- A strange `mode` from the client: refused, nothing changes.
- A league of another owner: the present message, nothing changes.
- Ticks survive a switch to all games and back.

### Task 1: Switch the mode

**Files:** Modify `src/app/actions/channelLeagues.ts`; Test `src/app/actions/channelLeagues.test.ts`

**Produces:** `setChannelMode(id: string, mode: ChannelGameMode): Promise<LeagueActionState>`

- [ ] Add `mode` to `calls` in the test (signed out, feature off, database failure, another owner, bad id come from the shared cases) and:
  the owner's switch calls `saveSettings(ID, me, { ...settings, mode: "SELECTED" }, any Date)` and refreshes; `"SOME"` gives `notAllowed` and no change.
- [ ] Run `bun test src/app/actions/channelLeagues.test.ts`: fails, no `setChannelMode`.
- [ ] Implement with `asPlayer`, `findForOwner` and `saveSettings`. Run again: passes.

### Task 2: The block on the page

**Files:** Modify `channels/[id]/page.tsx`, `channels/[id]/ChannelLeagueClient.tsx`, `channels/ChannelSettingsForm.tsx`, `messages/ru.json`, `messages/en.json`

**Consumes:** `setChannelMode`. **Produces:** `GameMode({ leagueId, mode, children })`, the button that switches to the other mode.

- [ ] The section stands right after "Channel" for every state. "Selected": the ticks, the hint of a league without a channel does not name "Post now",
  and the button "Post all games". "All games": one line and the button "Choose the games myself".
- [ ] The mode in the settings form follows the server.
- [ ] The texts that say "tick them below" and "come back and tick" fit the new place.
- [ ] Run `bun test`, `bun run lint`, `bunx tsc --noEmit`. By eye: new league, all → selected → ticks → all → selected; phone and desktop, both languages.
