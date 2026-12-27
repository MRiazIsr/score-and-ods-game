# NHL section (score predictions and virtual bets) — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24, including the total settled by the final score (rule 10).

## Intent

The app covers football only. The owner has wanted NHL for a long time: players
predict the score of NHL games and bet virtual coins on them, as they do in
football. Players predict; the app does not forecast scores itself.

## Goals

- A player can predict the regulation score of any NHL game before it starts.
- A player can bet virtual coins on NHL games of the day: 1X2, double chance, total goals.
- NHL has its own predictions table and its own betting table.
- Football pages, tables and numbers do not change.

## Non-goals (first version)

- NHL on the home page, and NHL points in the home page statistics.
- NHL private leagues, a page per game (crowd picks, team form), link previews.
- NHL standings, scorers, playoff bracket. Preseason and All-Star games.
- Puck line, two-way moneyline, period bets. Live odds and live betting.

## Anti-goals

- A failure of the NHL API must never stop the football sync, or the reverse.
- Bets that are profitable by design, because we settle them by another rule than the one the odds were priced for.
- Anything that looks like real money or advertising: no bookmaker name, logo or link.

## Decided by the owner

- Results come from the official NHL API.
- **Regulation time counts** (2026-12-24): a game won 4:3 in overtime is a 3:3 draw.
  One exception, approved the same day: the total is settled by the final score (rule 10).
- **NHL is a separate section** with its own tables and pages (2026-12-24).

## Approaches

1. *NHL as a third competition in the shared tables.* Least code, and private leagues
   and previews come for free. Football-only places (goals 2.5, rounds, home page) need changes.
2. *A separate section with its own tables and pages* — **picked by the owner**. Football
   is not touched. The cost is a second set of tables, queries and pages to maintain.

To keep that cost low, the section shares code that knows nothing about a sport:
`scorePrediction`, the settlement arithmetic, `betMath`, the ISO week helper, and the
UI components (`Segmented`, `PageHead`, `SectionHead`, `CompactScoreInput`,
`ScoreBoardTable`, bank bar, slip panel). Extracting a component out of a football page
is fine if football behaves the same. Tables and queries are not shared.

Odds source: the NHL API itself. The Odds API was rejected: football uses up to 372 of
its 500 free monthly credits, and its bulk `h2h` market is not documented to include a draw for hockey.

## Facts about the NHL API (checked on 2026-12-24)

Base URL `https://api-web.nhle.com/v1`, no key. It is undocumented and can change without notice.

- `/schedule/{date}` returns 7 days: `gameWeek[].date` and `.games[]`, plus `nextStartDate`,
  `regularSeasonStartDate`, `regularSeasonEndDate`, `playoffEndDate`. Finished games carry the score there.
- The 2026–27 regular season has 1344 games, up to 11 seen on one evening. It runs from
  2026-09-29 to 2027-04-10, playoffs until 2027-06-10.
- `gameType`: 1 preseason, 2 regular season, 3 playoffs.
- `gameState` seen: `FUT`, `OFF`. Expected as well, but not seen: `PRE`, `LIVE`, `CRIT`, `OVER`, `FINAL`.
- `gameScheduleState` seen: `OK`. Expected, but not seen: `PPD`, `SUSP`, `CNCL`, `TBD`.
- `gameOutcome.lastPeriodType` is `REG`, `OT` or `SO`. The score of a shootout game includes one goal for the winner.
- **Regulation score:** for `OT` and `SO` both sides have `min(home, away)`. All 485 such games of
  2025–26 and 2026–27 ended with a margin of exactly 1, so this is exact.
- About 24% of games are draws in regulation.
- `/partner-game/US/now` returns the odds of one game day: `currentOddsDate` and `games[]` with
  `gameId`, the same id as in the schedule. Seen in an archived response of 2026-10-15 with 11 games,
  about 3.5 hours before the first one. On 2026-12-24 it was empty: no games on 23–25 December.
- Each team has `odds[]` with `description`, `value` (American odds) and `qualifier`:
  - `MONEY_LINE_3_WAY`: qualifier `""` is a win of that team in regulation, `"Draw"` is the draw (repeated for both teams).
  - `OVER_UNDER`: `O6.5` on the home team, `U6.5` on the away team. Lines seen: 5.5 and 6.5.
  - The order of `odds[]` varies, so entries are found by `description` and `qualifier`.
- Not known: how early on a game day the odds appear.

## Rules

Same as in football unless listed here. The football rules are in `2026-12-22-odds-game-design.md`.

**Predictions**

1. Points: 3 exact score, 2 goal difference, 1 outcome, 0 otherwise, by the regulation score.
2. A prediction can be made and changed until the game starts, for any game of the season.

**Weeks**

3. NHL has no rounds, so a round is a **week**, Monday to Sunday, by the NHL's own game date
   (US Eastern). Week 1 is the week of `regularSeasonStartDate`. Numbering goes on through the playoffs.
   The label is "Week 13 · 21–27 Dec".
4. A game moved to another date moves to that week. Predictions and placed bets stay with the game.

**Bets**

5. A separate NHL bank: 5000 coins for the season and 1000 for each week that opened for betting. A new season starts anew.
6. A week opens, and grants its 1000 once, when the first of its games gets odds. Weeks before launch grant nothing.
7. A game can be bet on when it has not started, and all three 3-way odds are present and not older than 3 hours.
   Their age is the time the NHL gives with them, and they count only for the games of the day they are published for.
   So betting opens on the day of the game. The page says so, and lists only games with odds.
8. A slip has picks from one week, at most one pick per game. In practice an express covers one game day.
9. 1X2 and double chance are settled by the **regulation** score.
10. The **total is settled by the final score**: overtime goals count, and a shootout counts as one goal.
    The bookmaker prices it this way. Settled by regulation,
    "under 6.5" would have won 62% of the games in 2025–26 instead of 53%: always betting on it would make a profit.
    The pick is labelled "with overtime", and the rules tab explains it.
11. The line of the total differs by game, and is stored in the pick together with the odds.
    A changed line, like changed odds, rejects the slip and shows the new values.
12. A total equal to a whole line (6 goals, line 6) returns: the pick counts with odds 1.00.
13. Odds convert to decimal as `1 + a/100` for positive and `1 + 100/|a|` for negative values, rounded to 2 decimals.

## Data model

New tables, no relation to the football ones except `users`. Deleting a user deletes their rows.
Primary keys of teams and games are the NHL ids. `MatchStatus` is reused.

- `nhl_teams`: id, name ("Boston Bruins"), short name ("Bruins"), abbreviation, logo.
- `nhl_games`: id, season (20262027), game type, week, game date, start time (UTC), status, teams, final score,
  regulation score, last period type; odds home / draw / away / over / under, total line, odds time; sync time.
- `nhl_predictions`: the columns of `user_predictions`. Unique by user + game.
- `nhl_bet_rounds`: season, week, budget, opened at. Unique by season + week.
- `nhl_bet_slips`: user, round, stake, payout, settled at, created at.
- `nhl_bet_legs`: slip, game, pick, odds, total line (only for over / under). Unique by slip + game.
- Picks: `HOME`, `DRAW`, `AWAY`, `HOME_DRAW`, `HOME_AWAY`, `DRAW_AWAY`, `OVER`, `UNDER`.

The bank is computed from rounds and slips, never stored. Money is an integer, odds are Decimal.
The current season is the one with the latest regular season start that is in the database.

## Sync

A new step of the existing hourly fetcher, after football and isolated from it.

1. **Games.** Every hour: the previous, current and next week. Once a day: the whole season, following `nextStartDate`.
   Requests go one after another. Only game types 2 and 3 are stored.
2. **Status.** `FUT`, `PRE` → `TIMED`; `LIVE`, `CRIT`, `OVER` → `IN_PLAY`; `FINAL`, `OFF` → `FINISHED`. `PPD` → `POSTPONED`,
   `SUSP` → `SUSPENDED`, `CNCL` → `CANCELED`; these three win over the game state. An unknown value is logged and
   becomes `SCHEDULED`, which never scores or settles anything.
3. **Vanished games** (a playoff game 7 that was not needed): after a complete season sync, a game that has not started
   and is no longer in the schedule becomes `CANCELED`. If it returns, the next sync restores it.
   An incomplete or empty season response cancels nothing.
4. **Points** for finished games, with the same re-scoring on a corrected score as in football.
5. **Odds** every hour. A game that was not in a successful response loses its odds. A failed request keeps them, and rule 7 closes betting after 3 hours.
6. **Weeks and slips**: open weeks, then settle slips. Reruns are safe.

Responses are validated at the boundary (zod is already a dependency). A malformed game is skipped and logged; it does not fail the sync.

## Screens

The way in is a tile on the leagues page, next to the football competitions (changed by the owner on 2026-12-27, instead of a
sport switch). The section has three pages with a common switch:

```
 NHL       [ Games ]  [ Bets ]  [ Table ]

 Games:    ‹  Week 13 · 21–27 Dec  ›            opens on the current week
           Sun 27 Dec                           days in the player's time zone
           [logo] Bruins    –  Islanders [logo]   03:00    [3]:[2]  Save
           [logo] Oilers    –  Flames    [logo]   3:3, OT 4:3   your pick 2:2  +2

 Bets:     Bank 5 000     In play 300     Profit +700
           [ Games ] [ My slips ] [ Leaderboard ] [ Rules ]
           Bruins – Islanders      [1][X][2]  [1X][12][X2]  [O 6.5][U 6.5]   | slip panel as in football

 Table:    points of the predictions, this week / season
```

- The same bets and table also open on the pages "Bets" and "Leaderboard", where the NHL is in the list of tournaments (the owner, 2026-12-27).
- A card shows the regulation score first, then the final one if there was overtime or a shootout.
- No odds today: "Odds appear on the day of the game".
- All texts exist in English and Russian. The terms page names the NHL API as the source of NHL data and odds.
- Only signed-in players see the section, like the rest of the app. Banned and deleted players are hidden from the tables.

## Release

Two pull requests, each useful on its own:

1. **Predictions:** games, predictions, points, table, navigation.
2. **Bets:** odds, bank, slips, leaderboard, rules.

A merge to `main` deploys to production. No new secret and no server change is needed.
Before the second merge, a real response with odds is checked, also from the production server; games resume on 2026-12-26.

## Verification

- Unit tests: regulation score (REG, OT, SO), status mapping, week number (season start, new year, Sunday night games),
  odds parsing from the saved response of 2026-10-15, settlement (total with overtime, whole line, cancelled game).
- Database tests: parallel slips cannot overspend; a changed line or odds and a started game are rejected; a rerun of the sync changes nothing;
  a vanished game is cancelled only after a complete season sync.
- Manual: a real season loaded into the local database; both languages; phone and desktop; football pages unchanged.

## Left to the builder

File layout, names, exact styling within the Stadium components, query design, and what exactly is extracted for sharing.
