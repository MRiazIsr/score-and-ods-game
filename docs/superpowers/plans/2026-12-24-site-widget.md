# Site Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a league switches a widget on, and visitors of the owner's website make predictions in it with a name and a tag.

**Architecture:** A widget player is a row of `users` tied to one league. The widget is our page `/widget/<lang>/<league id>` in a frame that `public/widget.js` puts into the website; it reuses the screens of `src/app/tg`. Its API is a sibling of the mini app's, with a random key in place of Telegram's signature.

**Tech Stack:** Next.js 16 (App Router, `proxy.ts`), Prisma 5, PostgreSQL, next-intl, `bun test`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-24-site-widget-design.md`

## Global Constraints

- Base: `feat/league-telegram-tab` (PR 75) is merged into this branch; it goes to `main` first.
- Up to 5 websites, https only, `site.com` and `www.site.com` are one.
- Name 1–32 characters, never a leading "@"; tag `^[a-z0-9_]{2,32}$`, unique in `users.username`. Shown as `Mark @mark77`.
- `users.widget_email` is never copied to `users.email`, never in an answer of the widget's API. Only the winner's copy in `prize_awards.email` is shown, to the owner.
- No answer of the widget's API has a user id. It reads no cookies.
- Limits: 60 new players an hour per address, 300 requests a minute per address, 60 a minute per player.
- Only `/widget/*` loses `X-Frame-Options: DENY`.
- Code, comments and commits in English; one-line comments that say why. No new abstraction without a second user.
- Database tests need `TEST_DATABASE_URL` that ends in `_test`: an own database in the container `pckthscr-postgres`, port 5435.

## Review Focus

1. The website's storage is blocked (private window): the widget must still play until the page is closed. → Task 6
2. Monday morning, when it is still Sunday for the NHL: both ways of counting a league's week must agree. → Task 2
3. The owner pastes an address with a path, capitals, `www.`, a port, a Cyrillic domain or an address without a dot. → Task 4
4. The answer to the first save is lost and the visitor presses "Save" again: one player, no "tag taken". → Task 3
5. Two widgets of different leagues on one page: each keeps its own key and height. → Task 6

---

### Task 1: Widget players in the data

**Files:** Modify `prisma/schema.prisma`, `src/app/server/db/repositories/{userRepository,predictionRepository,channelTableRepository,privateLeagueRepository}.ts`. Create `prisma/migrations/20261225120000_site_widget/migration.sql`. Test: `src/app/server/db/repositories/widgetPlayers.db.test.ts`.

**Interfaces — Produces:**
- Columns `User.widgetLeagueId | widgetName(32) | widgetKeyHash(64, unique) | widgetEmail(255)`, `PrivateLeague.widgetSites String[]`, `PrizeAward.email(255)?`. `widget_league_id` references `private_leagues` with `ON DELETE CASCADE` and has an index.
- `userRepository.createWidgetPlayer(data: { leagueId: string; keyHash: string; username: string; name: string; email: string | null }): Promise<User | "taken">` — after any unique violation it returns the player with this key and league, if there is one.
- `userRepository.findByWidgetKey(leagueId: string, keyHash: string): Promise<User | null>` — also banned ones.
- `userRepository.setWidgetEmail(id: string, email: string): Promise<void>`
- `userRepository.widgetPlayers(leagueId: string, limit: number): Promise<{ userId: string; name: string }[]>` — newest first, without banned ones.
- `widgetPlayers(leagueId: string): Prisma.Sql` in `channelTableRepository.ts`: rows `(user_id, name, hidden, joined_at, site)` of players of the widget who are not banned here or on the site; `channelPlayers` has it as a third part.
- `privateLeagueRepository.setWidgetSites(id, ownerId, sites: string[]): Promise<boolean>`; `forWidget(id: string)`: `{ id, name, tournaments: TournamentCode[], channel: ChannelLeague | null } | null`, null when the widget is off or the owner is banned or deleted; `widgetSites(id): Promise<string[]>`, empty in the same cases.

- [ ] Write the tests: a repeated create with one key gives one player, also two at once; another key with the same tag gives `"taken"`; the tag of a site account is `"taken"`; the key of league A finds nobody in league B; deleting a league deletes its widget players and their predictions, and leaves the owner and a widget player of another league; `ban` removes a widget player from `channelTableRepository.table`, `unban` brings them back; `findAllForLeaderboard()` and `findScoreboardRows()` without ids, and `nhlRepository.scoreboardRows({})`, have no widget player; `widgetSites` is empty for a banned owner.
- [ ] Run them — FAIL. Write the schema and the migration (`prisma migrate diff` gives the SQL), then the functions. `ban` counts a widget player of this league as being in it and names them as the tables do.
- [ ] Run all database tests — PASS. Commit.

### Task 2: One table for an ordinary league, and prizes by email

**Files:** Modify `prizeRepository.ts`, `channelPlay.ts`, `tableCache.ts`, `prizes.ts`, `prizeClosing.ts`, `leaguePrizes.ts`, `src/app/(protected)/league/[id]/page.tsx`, `PrizeWinners.tsx`. Test: `leaguePrizes.test.ts`, `src/app/server/services/widgetTable.db.test.ts`, `prizeClosing.db.test.ts`.

**Interfaces — Produces:**
- `forPrizes<T extends { widget: boolean; email: string | null }>(ranking: T[]): T[]` in `leaguePrizes.ts` — drops widget players without an email and all but the first row of each email.
- `prizeRepository.ranking` returns rows with `widget` and `email`, already through `forPrizes`.
- `prizeRepository.leagueTable(leagueId, league, parts: LeaguePart[]): Promise<(TableRow & { widget: boolean })[]>`, everybody in the league, also without a prediction. `LeaguePart = { tournament: TournamentCode } & ({ season: string } | { from: string; to: string } | {})`.
- `channelPlay.fullTable` serves both kinds of leagues; `leagueTable` therefore works for the widget of any league. `leagueOnSite(leagueId, userId, period, codes)` for the page of an ordinary league that has widget players.
- `kept(leagueId, what: string, now, load)`; `forgetTables` deletes everything of the league.
- `PrizeWinner.mail: string | null`.

- [ ] Write the tests. `forPrizes`: account rows stay, a row without an email goes, the second row of one email goes. Table: with the data of `leagueBoard.db.test.ts` the ids and points equal `leagueEntries` for `week`, `season`, `all`, each tournament and the sum, also at `2026-12-28T03:00:00Z` (Monday in UTC, Sunday for the NHL); a widget player is in it; a league with no season loaded gives zeros. Closing: place 1 without an email, place 2 and 3 with the same one → the prize of place 1 goes to the second row, that of place 2 to the fourth; the award keeps the email after the player changed it.
- [ ] Run — FAIL. Implement. The page of a league uses the new table when the league has a widget player, `leagueEntries` otherwise.
- [ ] Run — PASS. Commit.

### Task 3: The API of the widget

**Files:** Create `src/app/server/services/widgetPlay.ts`, `src/app/api/widget/[lang]/[id]/{guard,route}.ts`, `table/route.ts`, `prizes/route.ts`, `picks/route.ts`, `email/route.ts`, `src/app/api/readJson.ts` (moved from the mini app's picks route). Modify `channelPlay.ts` (`games` exported, with the language of the team names). Test: `src/app/server/services/widgetGames.test.ts`, `src/app/api/widget/[lang]/[id]/widgetRoutes.db.test.ts`.

**Interfaces — Produces:**
- Header `Authorization: Widget <43 characters of base64url>`. No or an unknown key: a visitor. A banned player: 403.
- `GET .` → `{ channel: { title, username: null }, joined, prizes, games, face, email: boolean }`; `GET table?period=week|season` as in the mini app; `GET prizes` → `PrizeView`; `PUT picks { picks, player?: { name, tag, email? } }` → `{ results }`, 409 `{ error: "taken" }`, 400 when a visitor sends no valid player; `PUT email { email }` → `{}`.
- A game is that of the mini app plus `tournament?: string` (only with several tournaments). A football match has the negative id, so one list and one pick format hold both sports.
- `toFootballGame(match: MatchWithPick, now: Date)`; `soonOnly<T extends { startsAt: string }>(open: T[], now: Date): T[]` — 7 days, or the nearest day.

- [ ] Write the tests. `soonOnly`: 7 days; a break gives the first day only; empty. `toFootballGame`: open before the start, closed after; the score after 90 minutes counts when there was extra time. Routes: widget off and unknown language → 404; a visitor reads without a key; the first save makes a player and saves NHL and football; the same request again changes nothing and is 200; a taken tag is 409 and saves nothing; all games closed makes no player; a match of a tournament the league does not have is `unknown`; a banned player 403; no answer contains the email or an id of a user; the 61st new player of an address in an hour is 429; a session cookie changes nothing.
- [ ] Run — FAIL. Implement. Answers for visitors go through `kept`. Run — PASS. Commit.

### Task 4: Framing and the websites

**Files:** Create `src/app/lib/widgetSites.ts`, `src/proxy.ts`. Modify `next.config.ts`. Test: `src/app/lib/widgetSites.test.ts`.

**Interfaces — Produces:**
- `readSites(raw: string): string[] | "site" | "tooManySites"` — one address per line or separated by commas or spaces; without `www.`, each once.
- `frameAncestors(sites: string[]): string` — `frame-ancestors https://a.com https://www.a.com`, or `frame-ancestors 'none'`. In development also `http://localhost:*`.
- `proxy.ts` for `/widget/:path*`: sets that header; above the ceiling of page loads per league and minute it answers 503 with `'none'`; an error means `'none'`.

- [ ] Write the tests: `https://www.Site.com/news?x=1` → `site.com`; `спорт.рф` → `xn--n1aiep.xn--p1ai` or what `URL` gives; `localhost`, `1.2.3.4`, `site.com:8080`, `site.com; script-src *`, `javascript:alert(1)` → `"site"`; 6 → `"tooManySites"`; an empty text → `[]`.
- [ ] Run — FAIL. Implement. Run — PASS.
- [ ] `next build && next start`: `curl -I` of `/`, `/tg`, `/login`, `/api/health` and `/widget.js` is as before; `/widget/ru/<id>` has the hosts and no `X-Frame-Options`; an unknown id has `'none'`. Commit.

### Task 5: The screens of the mini app for two homes

**Files:** Modify `src/app/tg/{useLeague,picks}.ts`, `{TgApp,TgGames,TgTable,TgPrizes}.tsx`. Test: `useLeague.test.ts`.

**Interfaces — Produces:**
- `type Access = Telegram | { api: string; key: string }`; `request(access, path, body?: { picks: PickInput[] } | object)`; `Failure` gets `"taken"` (409).
- `TgGames` gets `widget?: { fields(failure: Failure | null): ReactNode; body(): object | null }`: the first 10 open games with "Show more", the save area under them, past games behind a button, `fields` in place of the consent for a visitor who typed something. `body` null: nothing is sent.
- Dates by `useLocale()`. `Rules` is exported.

- [ ] Extend `useLeague.test.ts`: a widget access calls its own address with `Widget <key>`; 409 gives `taken`; the mini app's calls stay as they are. Run — FAIL. Implement. Run — PASS.
- [ ] Look at `/tg` in the browser: unchanged. Commit.

### Task 6: The widget page and the script

**Files:** Create `public/widget.js`, `src/app/widget/[lang]/[id]/{layout,page,WidgetApp,JoinFields,EmailForm}.tsx`, `src/app/widget/useHost.ts`, `src/app/widget/texts.ts`, `messages/widget.{ru,en}.json`. Test: `src/app/widget/texts.test.ts`.

**Interfaces — Produces:**
- Messages, all `{ source: "pickthescore", type, … }`: frame → page `ready`, `height { height }`, `save { key }`; page → frame `key { key: string | null }`.
- The script: `data-league`, `data-lang`; the frame is hidden until `ready`; storage key `pickthescore:<league>`; each script answers only its own frame.
- `useHost(): { key: string; keep(): void } | null` — null until the page answered or 2 seconds passed; a new key is made with `crypto.getRandomValues` and is given to the page before the first save.
- `widgetTexts(lang)`: `{ app, prizes, aria }`; Russian is that of the mini app with the differences on top.

- [ ] Write the test: both languages have the same keys; no Russian text of the widget names Telegram or the channel, except the sentence that Telegram does not give the prizes.
- [ ] Implement. Check in a page of another origin: the frame appears, its height follows "Show more", a tag survives a reload, a blocked storage still plays, two widgets on one page, a page that is not named shows nothing. Commit.

### Task 7: The tab "Website" and the texts

**Files:** Create `src/app/(protected)/league/[id]/widget/{page,WidgetCode}.tsx`. Modify `LeagueTabs.tsx`, `LeagueClient.tsx`, `league/[id]/page.tsx`, `telegram/page.tsx`, `src/app/actions/leagues.ts`, `messages/{ru,en}.json`, `next.config.ts` (an hour of cache for `/widget.js`), `src/app/page.tsx`. Test: `src/app/actions/leagues.test.ts`.

**Interfaces — Produces:** `setWidgetSites(id: string, raw: string): Promise<LeagueActionState>`; `LeagueTabs({ id, active: "league" | "telegram" | "widget", telegram: boolean })`.

- [ ] Write the tests: a wrong address, six addresses and a stranger get their messages and change nothing; an empty text is refused on saving and is what "Switch off" sends.
- [ ] Implement the tab in the order of the spec; the note for members on the page of the league; privacy policy, terms and landing page in both languages.
- [ ] Look at it: owner and member, a league of a channel and an ordinary one, phone and desktop, both themes and languages. Commit.

### Task 8: Load, review, pull request

- [ ] Load test of a visit without a key and of a first save with 10,000 players, compared with `/tg` on the same machine; set the ceiling of the proxy from it and write the numbers into the spec.
- [ ] `bun run lint`, `bunx tsc --noEmit`, `bun test` with the database, `bun run build`, both script bundles.
- [ ] A fresh reviewer on the whole branch; fix what is real. Push, open the pull request, do not merge.
