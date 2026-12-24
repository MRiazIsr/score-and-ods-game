# Telegram Channel League Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A channel admin connects a bot that posts NHL games, takes predictions in a mini app, and posts results with a table of Telegram names.

**Architecture:** Everything lives in the existing Next.js app and database. New `channel_*` tables point to `users` and `nhl_games`; predictions stay in `nhl_predictions`. A webhook connects channels, a small script on a 5-minute timer posts, and a page `/tg` with its own signed API is the mini app.

**Tech Stack:** Next.js 16, React 19, TypeScript, Prisma 5 + PostgreSQL 16, next-intl, zod 4, `fetch` for the Bot API, bun test.

**Spec:** `docs/superpowers/specs/2026-12-24-telegram-channel-bot-design.md`

## Global Constraints

- Branch from `origin/main`; the NHL section is already merged there. Run `bun install` first.
- No new npm dependencies.
- The feature is off (pages and routes answer 404, the script does nothing) until all four variables are set:
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_APP_NAME`, `TELEGRAM_WEBHOOK_SECRET`.
- The bot token never appears in a log, an error text, a commit or a command line. Bot API URLs contain it, so URLs are never logged.
- A missed post is better than a duplicate.
- The bot and the mini app name no price, no bets, no odds, and do not link to the site.
- Football, bets, private leagues and the site's sign-in do not change.
- Site pages have texts in `messages/en.json` and `messages/ru.json`. Posts, bot answers and the mini app are Russian only, in the new `messages/telegram.ru.json`.
- Every task ends with `bun run lint && bunx tsc --noEmit && bun test` passing.
- Database tests run only with `TEST_DATABASE_URL`, on a database whose name ends in `_test`. Never reset a database.
- A merge to `main` deploys to production. Secrets, the webhook and anything written on the server need the owner's yes.

## Review Focus

1. A posted game is moved by a month: the results of its evening still come out on time and say "перенесён". → Task 6
2. A player's name is `<b>x</b> & Co`, 300 characters long, or empty after cleaning: the post is still accepted by Telegram and the layout holds. → Tasks 5, 7
3. The admin changes the time from 18:00 to 12:00 at 15:00: nothing is posted by surprise, and the page says when the next post comes. → Tasks 3, 6
4. The mini app stays open overnight, and the player saves after some of the games have started: open games are saved, started ones are refused one by one with a clear text. → Tasks 7, 10
5. The bot is removed from the channel, then the channel is connected again: no old results are posted, the table is intact. → Tasks 6, 8

## Files

| File | Responsibility |
| --- | --- |
| `src/app/server/services/channelSchedule.ts` | Which day and time a post belongs to, pure |
| `src/app/server/services/channelTexts.ts` | Texts of both posts, Russian team names, pure |
| `src/app/server/services/channelPosting.ts` | What is due, claims, sending, "post now" |
| `src/app/server/services/channelBot.ts` | Answers to webhook updates |
| `src/app/server/telegram/{config,botApi,initData}.ts` | Settings, Bot API client, signature check |
| `src/app/server/db/repositories/channelLeagueRepository.ts` | Leagues, settings, ticks, connection |
| `src/app/server/db/repositories/channelPostRepository.ts` | Games of a post, claims |
| `src/app/server/db/repositories/channelTableRepository.ts` | Players and the table |
| `src/app/api/telegram/webhook/route.ts`, `src/app/api/tg/league/[code]/…` | Webhook; mini app API |
| `src/app/tg/…` | Mini app |
| `src/app/(protected)/channels/…`, `src/app/actions/channelLeagues.ts` | Pages of the admin |
| `scripts/channelPosts/index.ts`, `deploy/channel-posts.{service,timer}` | Scheduled run |

## Pull requests

A: Task 1. B: Tasks 2–6. C: Tasks 7, 8, 10. D: Tasks 9, 11. Each is safe to deploy, because the feature is off. Task 0 comes first and is never merged; Task 12 turns the feature on.

---

### Task 0: Throwaway check with a test bot

**Needs the owner:** a test bot from BotFather with a mini app registered at the tunnel address, a private test channel, the token in the local `.env`, and taps on iOS, Android, Desktop and Web. `ngrok` is installed on this machine.

- [ ] **Step 1:** In a branch `spike/telegram`, one page that loads `https://telegram.org/js/telegram-web-app.js` and shows which fields `initData` has (names of the fields, not values), and one script that posts a `url` button `https://t.me/<bot>/<app>?startapp=abcdefghjk` to the channel.
- [ ] **Step 2:** The owner opens it on the four clients. Record for each: is `user` there, is `start_param` there. On Web, record the origin of the parent frame (`document.referrer`); Task 10 needs it.
- [ ] **Step 3:** Send a `request_chat` button (`chat_is_channel: true`, `bot_administrator_rights` and `user_administrator_rights` with `can_post_messages`, `request_title: true`, `request_username: true`). Record the `chat_shared` message, and whether the bot can post right after it.
- [ ] **Step 4:** Point the test bot's webhook to `https://pickthescore.app/api/telegram/none`, send the bot a message, read `getWebhookInfo`. 404 = Cloudflare lets it through, 403 = blocked. Then `deleteWebhook`.
- [ ] **Step 5:** Write the four answers into the spec under "First step". Delete the branch.

If `user` is missing in step 2: the post button becomes `https://t.me/<bot>?start=l_<code>`, and Task 8 also answers `/start l_<code>` with a `web_app` button `https://<origin>/tg?code=<code>`. Nothing else changes.

### Task 1: NHL points that hold thousands of players

**Files:** Modify `src/app/server/db/repositories/nhlRepository.ts` (`scoreFinished`, `scoreboardRows`), `userRepository.ts` (`findAllForLeaderboard`), `src/app/(protected)/nhl/scoreboard/page.tsx`. Test: `nhlRepository.db.test.ts`.

**Interfaces:**
- Produces: `scoreFinished(season, now): Promise<number>` with the same meaning. `findAllForLeaderboard(ids?: string[], opts?: { siteOnly?: boolean })`. A **Telegram-only** account has `telegramId`, and neither `email` nor `googleId`.

- [ ] **Step 1: Failing database tests**

```ts
test("equal predictions are scored together, and a second run writes nothing", …);
// 3 players with 3:2 and 1 with 0:0 on a finished 3:2 game → returns 4, points 3,3,3,0; again → 0
test("a corrected score is scored again", …);            // 3:2 → 2:2 : returns 4, the 0:0 player gets 2
test("a Telegram-only account is not in the site's table", …);
// users: email, google only, telegram only, telegram + email → scoreboardRows has rows of all but the third;
// findAllForLeaderboard(undefined, { siteOnly: true }) leaves out the third even with a football prediction
```

- [ ] **Step 2: Run** `TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5435/odds_game_test bun test nhlRepository.db` → FAIL.
- [ ] **Step 3: Implement.** `scoreFinished`: one raw query selects the distinct `(game_id, home_score, away_score, home_score_reg, away_score_reg)` whose points are missing, or whose `scored_actual_*` or `rules_version` `IS DISTINCT FROM` the current ones. For each group call `scoredColumns` and write with one `updateMany` by game and predicted score. Remove the `shortcut:` comment. The NHL page passes `siteOnly: true`; the football pages do not.
- [ ] **Step 4: Run again** → PASS, and all older NHL tests unchanged.
- [ ] **Step 5: Commit** `perf(nhl): award points per score, keep Telegram accounts out of the site's table`

### Task 2: When to post

**Files:** Create `src/app/server/services/channelSchedule.ts`, `channelSchedule.test.ts`.

**Interfaces — produces** (days are `"YYYY-MM-DD"`, times `"HH:MM"`):

```ts
export interface PostTimes { timeZone: string; gamesTime: string; resultsTime: string }
/** The games post of a day covers [from, to): from its own time to the time of the next one. */
export interface GamesSlot { day: string; from: Date; to: Date }
export function isTimeZone(value: string): boolean;                       // Intl accepts it
export function zoneLabel(timeZone: string, locale: string): string;      // "Москва"   (timeZoneName "shortGeneric")
export function utcOffset(timeZone: string, at: Date): string;            // "UTC+3", "UTC" for zero
export function localDay(at: Date, timeZone: string): string;
/** A time skipped by the change to summer time moves on by the gap; a repeated one means the first. */
export function zonedInstant(day: string, time: string, timeZone: string): Date;
export function slotOf(day: string, t: PostTimes): GamesSlot;
export function currentSlot(now: Date, t: PostTimes): GamesSlot;
export function nextDay(day: string, days?: number): string;
/** The first results time that comes at least 2 hours after the start of the last game. */
export function resultsDueAt(lastStart: Date, t: PostTimes): Date;
export const RESULTS_WAIT_MS = 6 * 3_600_000;
```

- [ ] **Step 1: Failing tests**

```ts
const MSK = { timeZone: "Europe/Moscow", gamesTime: "12:00", resultsTime: "09:00" };
const at = (s: string) => new Date(s);
test("a slot lasts from one post to the next", () => {
    expect(currentSlot(at("2026-12-26T09:00:00Z"), MSK)).toEqual({ day: "2026-12-26", from: at("2026-12-26T09:00:00Z"), to: at("2026-12-27T09:00:00Z") });
    expect(currentSlot(at("2026-12-26T08:59:59Z"), MSK).day).toBe("2026-12-25");
});
test("other zones", () => {
    expect(zonedInstant("2026-12-27", "08:00", "Asia/Vladivostok")).toEqual(at("2026-12-26T22:00:00Z"));
    expect(zonedInstant("2027-01-01", "00:00", "America/New_York")).toEqual(at("2027-01-01T05:00:00Z"));
});
test("summer time in New York", () => {
    const NY = { timeZone: "America/New_York", gamesTime: "12:00", resultsTime: "09:00" };
    expect(slotOf("2027-03-13", NY)).toEqual({ day: "2027-03-13", from: at("2027-03-13T17:00:00Z"), to: at("2027-03-14T16:00:00Z") });
    expect(zonedInstant("2027-03-14", "02:30", NY.timeZone)).toEqual(at("2027-03-14T07:30:00Z"));
    expect(zonedInstant("2026-11-01", "01:30", NY.timeZone)).toEqual(at("2026-11-01T05:30:00Z"));
});
test("slots of 400 days have no gap and no overlap", …); // slotOf(d).to equals slotOf(nextDay(d)).from in Moscow, Vladivostok, New York, for 12:00 and 02:30
test.each([["03:00", "2026-12-27T06:00:00Z"], ["04:00", "2026-12-27T06:00:00Z"], ["04:01", "2026-12-28T06:00:00Z"]])(
    "last game at %s UTC", (t, due) => expect(resultsDueAt(at(`2026-12-27T${t}:00Z`), MSK)).toEqual(at(due)));
test("labels", …); // zoneLabel("Europe/Moscow","ru") "Москва"; utcOffset Moscow "UTC+3"; "UTC" → "UTC"; isTimeZone("Mars/Base") false
```

- [ ] **Step 2: Run** `bun test channelSchedule` → FAIL. **Step 3: Implement** with `Intl.DateTimeFormat` only. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(channels): schedule of the channel posts`

### Task 3: Tables, leagues and connection

**Files:** Modify `prisma/schema.prisma`, `privateLeagueRepository.ts` (export `newCode`). Create the migration `channel_leagues`, `channelLeagueRepository.ts`, `channelLeagueRepository.db.test.ts`.

**Schema** (snake_case columns like the rest; every relation to a league or a user is `onDelete: Cascade`):

| Model | Columns |
| --- | --- |
| `ChannelLeague` | `id` uuid, `ownerId`, `name` 40, `mode` enum `ChannelGameMode { ALL SELECTED }`, `timeZone` 64, `gamesTime` 5, `resultsTime` 5, `code` 16 unique, `chatId` BigInt? unique, `chatTitle` 255?, `chatUsername` 64?, `activeFrom`?, `createdAt` |
| `ChannelConnectCode` | `codeHash` 64 id (SHA-256), `leagueId`, `telegramId` 32?, `expiresAt` |
| `ChannelLeagueGame` | id (`leagueId`, `gameId`), `selected` bool, `day` Date?, `postedStart`?; index (`leagueId`, `day`) |
| `ChannelLeaguePlayer` | id (`leagueId`, `userId`), `name` 64, `hidden` bool, `joinedAt`; index `userId` |
| `ChannelPost` | id (`leagueId`, `kind`, `day`), `kind` enum `ChannelPostKind { GAMES RESULTS }`, `messageId`?, `sentAt`?, `createdAt` |

Changed during Task 6: `selected` became `selectedAt` (when the game was ticked, null = not ticked), `selectGames` takes `now` as its last parameter, `ChannelLeague` got `resultsFrom` (like `activeFrom`, for results), and `postNow` takes the day that the page showed. The reasons are in the design.

Meaning: `chatId` null with a `chatTitle` = disconnected; without = never connected. `day` null = ticked, not posted. `postedStart` = start time when posted. A `ChannelPost` without `sentAt` = sent with an unknown result.
`activeFrom` = scheduled posts start with the first slot whose `from` is not earlier; set on connecting and when a time or the zone changes.

**Interfaces — produces:**

```ts
export interface ChannelSettings extends PostTimes { name: string; mode: ChannelGameMode }
export const MAX_CHANNEL_LEAGUES = 3;
export const channelLeagueRepository = {
    create(ownerId: string, s: ChannelSettings): Promise<{ id: string } | null>,   // null: already 3
    listForOwner(ownerId: string): Promise<ChannelLeague[]>,
    findForOwner(id: string, ownerId: string): Promise<ChannelLeague | null>,
    findByCode(code: string): Promise<ChannelLeague | null>,
    connected(): Promise<ChannelLeague[]>,
    saveSettings(id: string, ownerId: string, s: ChannelSettings, now: Date): Promise<boolean>,
    /** Replaces the ticks. Posted games are not touched. */
    selectGames(id: string, ownerId: string, gameIds: number[]): Promise<boolean>,
    delete(id: string, ownerId: string): Promise<boolean>,
    /** The plain code, valid for 1 hour. Older codes of the league stop working. */
    newConnectCode(id: string, ownerId: string, now: Date): Promise<string | null>,
    /** Ties the code to the first Telegram account that brings it. */
    claimConnectCode(code: string, telegramId: string, now: Date): Promise<boolean>,
    bindChannel(telegramId: string, chat: { id: number; title: string; username: string | null }, now: Date):
        Promise<{ ok: true; name: string } | { ok: false; reason: "noCode" | "taken" }>,
    disconnect(chatId: number): Promise<void>,
};
```

- [ ] **Step 1: Failing database tests**

```ts
test("a fourth league is refused, also in parallel", …);                       // 4 create() at once → 3 ids, 1 null
test("only the owner sees and changes a league", …);                           // every method with another owner → null / false
test("a code works for one Telegram account and one hour", …);                 // first claim true, same account true, other false, after 61 min false, a new code kills the old
test("binding uses up the code and sets activeFrom", …);                       // second bindChannel → noCode
test("a channel of another league is refused", …);                             // "taken"; after disconnect() of that league → ok
test("binding the same league again keeps games and players", …);
test("changing a time or the zone moves activeFrom, changing the name does not", …);
test("replacing ticks keeps posted games", …);
```

- [ ] **Step 2: Run** → FAIL. **Step 3:** Write the schema, `bunx prisma migrate dev --create-only --name channel_leagues`, read the SQL (only new tables and enums), apply to the local and the test database.
- [ ] **Step 4: Implement**, with the same lock per player as `privateLeagueRepository`. `taken` comes from the unique key on `chat_id` (`isUniqueViolation`). **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(channels): leagues for Telegram channels`

### Task 4: Players and the table

**Files:** Create `channelTableRepository.ts`, `channelTableRepository.db.test.ts`.

**Interfaces — produces:**

```ts
export interface TableRow { userId: string; place: number; name: string; points: number; exact: number }
export type TablePart = { season: number } | { season: number; week: number } | { day: string };
export const channelTableRepository = {
    /** Adds the player, or refreshes the name. Never un-hides. */
    join(leagueId: string, userId: string, name: string): Promise<void>,
    isPlayer(leagueId: string, userId: string): Promise<boolean>,
    setHidden(leagueId: string, ownerId: string, userId: string, hidden: boolean): Promise<boolean>,
    playerCount(leagueId: string): Promise<number>,
    /** Best first. `userId` adds that player's own row when it is outside the limit. */
    table(leagueId: string, part: TablePart, limit: number, userId?: string): Promise<{ rows: TableRow[]; me: TableRow | null }>,
    /** For the admin: hidden ones too, newest first. */
    players(leagueId: string, limit: number): Promise<{ userId: string; name: string; hidden: boolean }[]>,
    /** Newest first. Predictions counts those of the league's players. */
    posts(leagueId: string, limit: number): Promise<{ kind: ChannelPostKind; day: string; sentAt: Date | null; predictions: number }[]>,
};
```

- [ ] **Step 1: Failing database tests**

```ts
test("only posted games of this league count", …);              // a prediction on a ticked, not posted game and on another league's game → 0 points
test("one prediction counts in two leagues of the player", …);
test("order: points, exact, goal difference, outcome, then who joined first", …);
test("hidden, banned and deleted players are in no table, and places close up", …);
test("week and season", …);                                     // a game of the last season counts in neither
test("a player outside the limit still gets the own row", …);   // limit 2, 4th player → me.place 4
test("a player without finished games is listed with 0", …);
test("5000 players with 20 games each take less than a second", …);
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `table` as one SQL query: league players, left join posted games (`day IS NOT NULL`) with `nhl_predictions`, `SUM(points_awarded)`, counts by `points_rule`, `ROW_NUMBER()`. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(channels): players and table of a channel league`

### Task 5: Texts of the posts

**Files:** Create `channelTexts.ts`, `channelTexts.test.ts`, `messages/telegram.ru.json`.

**Interfaces — produces:**

```ts
export interface PostGame { id: number; startsAt: Date; home: { abbrev: string; shortName: string }; away: { abbrev: string; shortName: string } }
export interface ResultGame extends PostGame { outcome: "finished" | "moved" | "cancelled" | "running"; regulation: ScoreTuple | null; final: (ScoreTuple & { by: "OT" | "SO" }) | null }
export function teamName(team: { abbrev: string; shortName: string }): string;       // unknown abbreviation → shortName
/** `@username`, or first and last name; control and direction marks removed, at most 64 characters, "Игрок" when nothing is left. */
export function playerName(user: { username?: string; first_name: string; last_name?: string }): string;
export function gamesPost(games: PostGame[], timeZone: string): string;               // HTML for parse_mode "HTML"
export function resultsPost(r: { games: ResultGame[]; timeZone: string; best: TableRow[]; table: TableRow[]; players: number }): string;
export const POST_BUTTON = { games: "Сделать прогноз", results: "Вся таблица" };
```

Names: ANA Анахайм, BOS Бостон, BUF Баффало, CGY Калгари, CAR Каролина, CHI Чикаго, COL Колорадо, CBJ Коламбус, DAL Даллас, DET Детройт, EDM Эдмонтон, FLA Флорида, LAK Лос-Анджелес, MIN Миннесота, MTL Монреаль, NSH Нэшвилл, NJD Нью-Джерси, NYI Айлендерс, NYR Рейнджерс, OTT Оттава, PHI Филадельфия, PIT Питтсбург, SEA Сиэтл, SJS Сан-Хосе, STL Сент-Луис, TBL Тампа-Бэй, TOR Торонто, UTA Юта, VAN Ванкувер, VGK Вегас, WSH Вашингтон, WPG Виннипег.

- [ ] **Step 1: Failing tests.** The first two compare the whole text with the samples in the spec, parts 2 and 4.

```ts
test("games post", …);
test("results post", …);                         // "3:2", "1:1 (2:1 ОТ)", "3:3 (4:3 Б)"; best with "+6"; "Играют: 214"
test("two dates are grouped", …);                // title "НХЛ · игры 26–27 декабря", a line with the date before each group; across months "31 декабря – 1 января"
test("moved, cancelled, still running", …);      // "перенесён", "отменён", "ещё не закончен"
test("nobody predicted", …);                     // players 0 → only the scores: no best, no table, no "Играют"
test("nobody scored that night", …);             // best [] → no line "Лучшие"
test("a hostile name is escaped and cut", () => {
    expect(playerName({ first_name: "<b>x</b> & Co" })).toBe("<b>x</b> & Co");       // stored as typed
    expect(playerName({ first_name: "\u202E\u0000", last_name: "" })).toBe("Игрок");
    expect(playerName({ first_name: "я".repeat(300) })).toHaveLength(64);
});                                              // in resultsPost: "&lt;b&gt;x&lt;/b&gt; &amp; Co"
test("16 games and 10 names of 64 characters stay under 4096 characters", …);
test("all 32 teams have a Russian name", …);
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Build the range of dates by hand: `formatRange` differs between Node and Bun. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(channels): texts of the channel posts`

### Task 6: Bot API and posting

**Files:** Create `src/app/server/telegram/config.ts`, `botApi.ts`, `botApi.test.ts`, `channelPostRepository.ts`, `channelPosting.ts`, `channelPosting.db.test.ts`.

**Interfaces — produces:**

```ts
// config.ts — null unless all four variables are set
export function telegramConfig(): { token: string; username: string; app: string; webhookSecret: string } | null;
export function leagueLink(config: { username: string; app: string }, code: string): string;   // https://t.me/<username>/<app>?startapp=<code>
// botApi.ts
export type SendResult = { kind: "sent"; messageId: number } | { kind: "refused"; gone: boolean; description: string } | { kind: "unknown" };
export interface BotApi {
    sendPost(chatId: number, html: string, button: { text: string; url: string }): Promise<SendResult>;
    /** An answer in the private chat. Failures are logged, not thrown. */
    reply(chatId: number, text: string, keyboard?: unknown): Promise<void>;
    /** Whether this account may post in the channel: its creator, or an administrator with can_post_messages. */
    canPost(chatId: number, userId: number): Promise<boolean>;
    botId: number;                                                                 // the part of the token before ":"
}
export function createBotApi(token: string, fetcher?: typeof fetch): BotApi;
// channelPosting.ts
export type PostOutcome = "sent" | "nothing" | "already" | "refused" | "unknown";
export async function runDuePosts(bot: BotApi, now?: Date): Promise<Record<PostOutcome, number>>;
export async function postNow(league: ChannelLeague, bot: BotApi, now?: Date): Promise<PostOutcome>;
/** For the admin page: the next scheduled post, and what "Post now" would send. Null: no games within 7 days. */
export async function plannedPosts(league: ChannelLeague, now?: Date): Promise<{ scheduled: { at: Date; games: PostGame[] } | null; now: { day: string; games: PostGame[] } | null }>;
```

**Rules the code follows:**
- `sendPost`: HTTP 400, 403 and 429 → `refused`; `gone` for 403 and for "chat not found" → the league is disconnected. A connection that was never opened (`ENOTFOUND`, `EAI_AGAIN`, `ECONNREFUSED`) → `refused`. A timeout (15 s), a broken connection, 5xx → `unknown`. Link previews off.
- Games post: `slot = currentSlot(now)`, only when `slot.from >= activeFrom`. Games with `now < startsAt < slot.to`, status open, without a `day` in this league; in SELECTED mode only ticked ones.
- Claim in one transaction: insert the `ChannelPost` (a unique violation → `already`), write `day` and `postedStart` of the games. `sent` → store `messageId`, `sentAt`. `refused` → delete the post, delete the games that were not ticked, clear `day` of the ticked ones. `unknown` → leave everything.
- "Post now": the first slot from the current one to 7 days ahead that has no games post and has games.
- Results for day D: a games post exists, no results post. `due = resultsDueAt(max postedStart)`. A game is settled when FINISHED, CANCELED, POSTPONED, SUSPENDED, or `startsAt > postedStart + 12 h` ("moved"). Send when `now >= due` and all are settled, or when `now >= due + RESULTS_WAIT_MS` and at least one is. After `due + 48 h` it is given up. `best` = `table({ day: D }, 3)` with points above 0; the table = `table({ season }, 10)`.
- One league after another; an exception in one is logged with the league id and does not stop the rest.

- [ ] **Step 1: Failing tests** for the client with a fake `fetch`: each line of the first rule; an error text never contains the token.
- [ ] **Step 2: Failing database tests** with a fake `BotApi` that records messages:

```ts
test("posts once a day, however often it runs", …);
test("two runs at the same time send one post", …);
test("a refusal is tried again, a timeout is not", …);
test("a channel that is gone disconnects the league, and others are still served", …);
test("nothing is posted for a time that passed before connecting", …);          // connected 15:00, time 12:00 → first post next day
test("a changed time does not post by surprise", …);                            // 18:00 → 12:00 at 15:00 → "nothing"; next day at 12:00 one post
test("post now replaces the scheduled post of that day", …);                    // on 24 Dec it takes the slot with the games of 26 Dec
test("selected games only; nothing ticked → nothing", …);
test("a started or already posted game is not posted", …);
test("results wait for the last game, at most 6 hours", …);
test("a game moved by a month does not hold back the results", …);              // status TIMED, startsAt + 30 days → "перенесён"
test("old results are not posted after connecting again", …);                   // 3 days later → nothing
test("nothing finished at all → no results post", …);
```

- [ ] **Step 3: Run** → FAIL. **Step 4: Implement. Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(channels): post games and results`

### Task 7: Mini app API

**Files:** Create `src/app/server/telegram/initData.ts`, `initData.test.ts`, `src/app/server/services/channelPlay.ts`, `channelPlay.db.test.ts`, routes `src/app/api/tg/league/[code]/route.ts`, `…/picks/route.ts`, `…/table/route.ts`. Modify `userRepository.ts`.

**Interfaces — produces:**

```ts
export interface TelegramUser { id: number; first_name: string; last_name?: string; username?: string }
export function verifyInitData(raw: string, token: string, now?: Date): { ok: true; user: TelegramUser } | { ok: false; reason: "invalid" | "expired" };
// userRepository
findByTelegramId(telegramId: string): Promise<User | null>;                       // also banned and deleted ones: the caller refuses them
createWithTelegram(telegramId: string, seed: string): Promise<User>;              // a lost race returns the other row
// JSON of the routes; the header is `Authorization: tma <initData>`
GET  /api/tg/league/<code>               → { channel: { title: string; username: string | null }; joined: boolean; games: NhlGameView[] }
PUT  /api/tg/league/<code>/picks         { picks: { gameId, home, away }[] } (1–50, scores 0–99) → { results: { gameId: number; result: "saved" | "closed" | "unknown" }[] }
GET  /api/tg/league/<code>/table?period=week|season → { rows: TableRow[]; me: TableRow | null; players: number }   // rows without userId
```

Errors: 401 `{ error: "invalid" | "expired" }`, 403 `blocked`, 404 `notFound` (also when the feature is off), 429 `tooMany` (60 a minute per Telegram id, `consumeRateLimit`).

- [ ] **Step 1: Failing tests** for the signature. The test signs with its own token by the documented scheme (all fields but `hash`, sorted, joined with `\n`; the key is HMAC-SHA-256 of the token with the key `WebAppData`):

```ts
test("a valid one gives the user", …);
test("a changed field, another token, no hash, no user, garbage → invalid", …);
test("23 h 59 min is fine, 24 h 1 min is expired, 6 min in the future is invalid", …);
test("a `signature` field takes part in the check", …);
```

- [ ] **Step 2: Failing database tests** for `channelPlay`:

```ts
test("opening creates no account; the first save does, once, also in parallel", …);
test("a game that is not posted in this league is 'unknown'", …);
test("one started game does not lose the other picks", …);                       // [saved, closed]
test("the name is refreshed on opening, and a hidden player stays hidden", …);
test("a banned or deleted account is blocked", …);
test("games: open ones, then finished ones of the last 7 days", …);
test("an old Telegram account comes back with its predictions", …);
```

- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** Compare hashes with `timingSafeEqual`. Reuse `nhlRepository.savePrediction` and `toNhlGameView`. Team names go through `teamName`. **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(channels): API of the mini app`

### Task 8: Connecting a channel

**Files:** Create `channelBot.ts`, `channelBot.test.ts`, `src/app/api/telegram/webhook/route.ts`.

**Interfaces:** Consumes `channelLeagueRepository`, `BotApi`. Produces `handleUpdate(update: unknown, bot: BotApi, leagues?: Pick<typeof channelLeagueRepository, "claimConnectCode" | "bindChannel" | "disconnect">, now?: Date): Promise<void>`.

| Update | What happens |
| --- | --- |
| private `/start <code>`, claimed | Answer with the button "Выбрать канал" (`request_chat` as in Task 0) |
| private `/start <code>`, not claimed | "Ссылка устарела. Открой страницу лиги на сайте и нажми «Подключить канал» ещё раз." |
| private, anything else | "Я провожу конкурсы прогнозов в каналах. Лигу для канала создают на сайте." |
| `chat_shared` | `canPost` for the person, then for the bot, then `bindChannel`. The answer says it is connected, or why not: not an admin, the bot may not post, the channel is taken, the code is old. The keyboard is removed on success |
| `my_chat_member`, the bot is no longer an administrator with `can_post_messages` | `disconnect(chat.id)` |
| anything else | Nothing |

- [ ] **Step 1: Failing tests:** one per row and per reason, with fakes; also `{}`, `null`, and a message from a group → nothing, no exception. For the route: no or a wrong `X-Telegram-Bot-Api-Secret-Token` → 401 and no handling; an exception inside → 200 and a log line; feature off → 404.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**, updates read with zod. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(channels): connect a channel through the bot`

### Task 9: Pages of the admin

**Files:** Create `src/app/actions/channelLeagues.ts`, `channelLeagues.test.ts`, `src/app/(protected)/channels/page.tsx`, `ChannelSettingsForm.tsx`, `channels/[id]/page.tsx`, `ChannelLeagueClient.tsx`. Modify `src/proxy.ts` (add `/channels/:path*`), `LeaguesSidebar.tsx` and its page (link, only when the feature is on), `messages/{en,ru}.json` (`channels.*`, `legal.privacy`), `README.md`.

**Interfaces — produces** server actions, each checking the session and the owner: `createChannelLeague`, `saveChannelSettings`, `selectChannelGames`, `connectChannel(id): Promise<{ url: string } | { message: string }>` (`https://t.me/<bot>?start=<code>`), `postChannelNow`, `setChannelPlayerHidden`, `deleteChannelLeague`.

- [ ] **Step 1: Failing tests** for the actions: signed out, another owner, a bad zone, a bad time (`"24:00"`, `"9:00"`), a bad name, a fourth league → a message and no change.
- [ ] **Step 2: Implement the actions.** The name goes through `cleanLeagueName`; times match `/^([01]\d|2[0-3]):[0-5]\d$/`; the zone passes `isTimeZone`.
- [ ] **Step 3: `/channels`:** the player's leagues, and the form while there are fewer than 3: name, "Все игры / Выбранные", zone, two times. The zone is a native `select` with `Intl.supportedValuesOf("timeZone")`, labelled "Москва (UTC+3)", preset to the browser's zone; times are native `input type="time"`. Under each time "у тебя это 11:00, Иерусалим", only when the zones differ. The line "Бесплатно на время теста."
- [ ] **Step 4: `/channels/[id]`:** state of the connection with "Подключить канал"; settings; in SELECTED mode checkboxes with the games of this and the next NHL week (posted ones checked and locked); from `plannedPosts` the time and games of the next scheduled post, and "Опубликовать сейчас" with the games it would send, or "В ближайшие 7 дней игр нет"; the last 10 posts with "не знаем, дошёл ли пост" when `sentAt` is null; number of players; the newest 100 players with hide / show; delete with `LeagueAction`.
- [ ] **Step 5: Privacy page,** both languages, "What we store": the Telegram id and name of those who play in a Telegram channel. "What other players see": that name and points in the channel's table and posts. Update the date.
- [ ] **Step 6: Check in the browser** with local data and a fake token: both languages, 375 px and desktop, light and dark, keyboard only, no console errors; with the variables unset `/channels` is 404 and the link is gone.
- [ ] **Step 7: Commit** `feat(channels): pages for channel admins`

### Task 10: Mini app

**Files:** Create `src/app/tg/layout.tsx`, `page.tsx`, `TgApp.tsx`, `TgGames.tsx`, `TgTable.tsx`, `useTelegram.ts`. Modify `next.config.ts`.

- [ ] **Step 1: Headers.** `X-Frame-Options: DENY` for every path except `/tg`; `/tg` gets `Content-Security-Policy: frame-ancestors <origins recorded in Task 0>`. `/tg…` paths such as `/tgx` keep `DENY`. Check with `curl -sI` on `/tg`, `/tgx`, `/`, `/login`.
- [ ] **Step 2: Shell.** `robots: noindex`. The layout loads `telegram-web-app.js` and gives its children `messages/telegram.ru.json` with locale `ru`, whatever the site's language cookie says. `useTelegram` returns `{ initData, code }`, calls `ready()` and `expand()`, and sets `data-theme` from `colorScheme`, also on `themeChanged`. Without `initData`: "Открой это приложение из поста в Telegram."
- [ ] **Step 3: Predictions tab.** Rows with Russian team names, the time in the device's zone, `CompactScoreInput`, and one "Сохранить" that sends only changed and complete picks. When not joined yet, above the button: "Твоё имя в Telegram появится в таблице канала." Started games turn into closed rows with "Игра уже началась"; the rest stay saved. Finished: regulation score, final score in brackets, the pick and points. No open games: "Новые игры появятся после следующего поста в канале."
- [ ] **Step 4: Table and rules tabs.** Week / season with `Segmented`, top 100, the own row pinned below when it is outside. Rules: 3 / 2 / 1 points, regulation time with the example 4:3 in overtime = 3:3, one prediction counts in all channels. "Подписаться" opens `https://t.me/<username>` with `openTelegramLink`, only for a public channel.
- [ ] **Step 5: Errors.** `expired` → "Открой приложение заново"; no network → a text with "Повторить", and typed scores stay.
- [ ] **Step 6: Check in the browser** at 320, 375 and 768 px, light and dark, with `initData` signed by a local test token: save, change, a game that starts while the page is open (move its `starts_at` in the local database), expired data, a wrong code, 11 games, a 64-character name.
- [ ] **Step 7: Commit** `feat(channels): mini app`

### Task 11: Timer and deployment

**Files:** Create `scripts/channelPosts/index.ts`, `deploy/channel-posts.service`, `deploy/channel-posts.timer`. Modify `package.json` (`channel-posts:build`, like `fetcher:build`), `Dockerfile`, `.github/workflows/deploy.yml`, `deploy/docker-compose.yml`, both `.env.example`, `deploy/README.md`.

- [ ] **Step 1: Script.** Without arguments: `runDuePosts`, one log line with the counts, exit code 1 on an exception. `--set-webhook`: `setWebhook` to `${APP_ORIGIN}/api/telegram/webhook` with the secret and `allowed_updates: ["message", "my_chat_member"]`, then prints `getWebhookInfo` without the token. Feature off: "[channels] off", exit code 0.
- [ ] **Step 2: Units.** The service copies `fetcher.service` with the other bundle and `TimeoutStartSec=4min`. Timer: `OnCalendar=*:0/5`, `Persistent=false`.
- [ ] **Step 3: Deploy.** The four variables go the same way as `ODDS_API_KEY`: workflow → `.env` → compose with an empty default. Extend the explicit list of copied units, and `systemctl enable --now`.
- [ ] **Step 4: Check.** `bun run channel-posts:build && node dist/channelPosts/index.js` without the variables → "off", 0. `docker build` passes. `systemd-analyze verify` is not available on macOS: compare the units with the fetcher's line by line.
- [ ] **Step 5: README:** how to see the log, how to stop the posts (`systemctl stop channel-posts.timer`), how to set the webhook.
- [ ] **Step 6: Commit** `feat(channels): run the posts every 5 minutes`

### Task 12: End to end and release

- [ ] **Step 1:** With the test bot, the tunnel and the local database, the whole path of the spec on iOS, Android, Desktop and Web: connect, "Post now", predict, finish a game by hand in the local database, results post. Then remove the bot from the channel and connect again.
- [ ] **Step 2:** A review of all four pull requests against the spec, and fixes.
- [ ] **Step 3: The owner** creates the real bot and its mini app (`https://pickthescore.app/tg`), and adds the four values to GitHub. An older `TELEGRAM_BOT_TOKEN` may still be there from the removed Telegram sign-in: it must be replaced.
- [ ] **Step 4: With the owner's yes:** deploy, then on the server `docker compose exec app node dist/channelPosts/index.js --set-webhook`.
- [ ] **Step 5:** Connect one own channel in production, "Post now", one prediction, and wait for one scheduled post and one results post before the first admin is invited.
