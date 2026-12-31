# Modules of a league: matches, scoring, table, Telegram — design

**Date:** 2026-12-28
**Status:** Approved by the owner on 2026-12-28.
**Replaces in part:** `2026-12-24-telegram-channel-bot-design.md` and `2026-12-24-channel-shared-league-design.md`. Their non-goals
"football in a channel" and "connecting a channel to a league that already exists" no longer hold.

## Intent

A league of a Telegram channel has its own form, plays the NHL only and has its own calculation of the table. The owner asked why it is
not simply a league. It should be: Telegram is a module that is connected to a league, for every sport.

## Decided by the owner (2026-12-28)

- Nothing is made for one sport only: matches, rounds and the rest exist in every sport.
- The Telegram league is a separate generic module, connected to the main league.
- Scoring rules can be customised as separate modules that can be swapped. Without one, our own rules are the default.
- No entities that cannot be reused.
- Adapters over the present tables (approach A below).

## Approaches

- **A. Adapters over the present tables — chosen.** One contract, one adapter for each sport. Matches and predictions are not moved, so the risk
  for the data is small. The `nhl_*` tables stay for now.
- **B. One set of tables for all sports.** The cleanest, but it moves 6 tables, about 50 files, the bets and every prediction on a live site.
  A does not block it: the tables can be merged later behind the adapters.
- **C. A football copy of the channel tables.** Rejected: an entity that cannot be reused.

## Modules

| Module | Does | Comes from |
| --- | --- | --- |
| `modules/matches` | The contract of a source of matches and one adapter for each sport: find, save a prediction, seasons, raw SQL | `widgetPlay`, `prizeRepository` |
| `modules/leagues/table` | The only calculation of a league's table: site, widget, channel, prizes | `prizeRepository`, `channelTableRepository`, `leagueBoard` |
| `modules/scoring` | Prediction + score → points. `standard` (3 / 2 / 1) is the default | `ScoringService` |
| `modules/telegram` | Connecting a channel, schedule, posts, mini app | `channel*` |

- Only `modules/matches` knows the tables of a sport. The calendar of a tournament (whose midnight ends its day) is a field in `TOURNAMENTS`.
- A new sport is a record in `TOURNAMENTS` and one adapter.
- The rules belong to the **league**, not to Telegram: the league has one table, so the points in the channel, on the site and in the widget are the same.
- A rule sees the prediction and the score only. Odds or playoffs can be added later. It is an adapter that gives the points of one prediction and
  the same in SQL, and a test holds the two together. Ours is the default and uses the stored `points_awarded`; the points of the owner use the stored `points_rule`.
- The tables of the whole site always use the default rules.

## Behavior

1. Every league is created by the one form, `/league/new`. The button "League for a Telegram channel" and the page `/channels` go away; `/channels` leads to `/leagues`.
2. The owner of any league has the tab "Telegram", as with the widget. The module is switched on there.
3. The bot posts matches of the tournaments chosen in the league.
4. While Telegram is on, only posted matches count, as now. A league that already has points says so before it is switched on.
5. Switching off stops the posts. Players and predictions stay. The matches count by the choice of the league (6).
6. Since 2026-12-31 the choice of games belongs to the league, with Telegram or without it (decided by the owner). By default all matches count.
   When the owner chooses, those that started before that moment (`private_leagues.chosen_from`) and the ticked ones count: in the table, the prizes and the widget.

## Database

- `channel_league_games` gets the code of the tournament. The foreign key to `nhl_games` goes: the adapter checks that a match exists.
- `private_leagues.scoring` has the module of the rules and its settings. NULL, the default, means our rules.
- The version of step 2 keeps a unique index on `(league_id, game_id)` and the default `NHL` for the version before it. Step 3 drops both.
- `channel_league_games` belongs to `private_leagues` since 2026-12-31. `channel_leagues.mode` is only written, for a rollback: drop it in a later release.
- Matches and predictions are not moved. Every migration must work with the version before it (`deploy/README.md`).

## Order of work, one pull request each

1. `modules/matches` and one table. Nothing changes on the site.
2. `modules/telegram` on the common layer: football in channels, the migration.
3. The tab "Telegram" in every league; the button and `/channels` go.
4. `modules/scoring` with a choice of the rules, at first only `standard`.

## Non-goals

- Merging the `nhl_*` tables with the football ones.
- The home page, team form, bets and the tables of the whole site: they stay as they are.
- `tournamentRounds` already has one source for each sport and stays where it is. It needs `next-intl`, which must not get into the fetcher's bundle.

## Calls of the builder

- A change of the tournaments of a channel league starts its posts again from that moment, like a change of the mode: nothing goes out by surprise.
- The matches of a tournament that leaves the league leave its table and its mini app. They come back with the tournament.
- A post with several tournaments has a block for each. Football teams keep the names of the source: only the NHL has Russian ones.
- Switching off lets go of the channel, so another league can take it, and keeps the rest in `channel_leagues` with `is_on = false`. Players from Telegram stay in the table.
  The mini app is closed then: its link says that the league is not there, and works again when Telegram is switched on.
- The limit of 3 leagues with Telegram for one owner stays. It counts those where it is on.
- The ids of football and the NHL overlap. The widget and the mini app keep the present numbers (football is negative), because pages that are open
  during a deploy send them. The conversion is in `modules/matches` only.
