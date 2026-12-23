# Odds game (virtual betting bank) — design

**Date:** 2026-12-22
**Status:** Approved by the owner on 2026-12-22. Singles by default, double chance and goals 2.5 approved on 2026-12-23.

## Intent

The project was conceived as "score **and odds** game", but only the score half
exists. The odds half gives a player a virtual bank. Every round adds a budget.
The player builds a set of picks from bookmaker odds, as singles or as an
express (accumulator), and grows the bank with winnings.

Points for score predictions do not change. The two games are independent.

## Goals

- A player can bet virtual coins on upcoming matches: 1X2, double chance (1X, 12, X2), goals over / under 2.5.
- Picks are separate singles, each with its own stake. The player turns on an express (2 or more picks) on purpose.
- The bank carries over between rounds. Every round adds the same budget to everyone.
- A leaderboard shows who plays the odds best.

## Non-goals (first version)

- Live betting, system bets, handicaps.
- Both teams to score, exact score and cards: The Odds API serves them one match at a
  time. After 1X2 and goals, about 128 free credits a month are left, enough for one
  such market loaded once per match. Corners: our match data has no corner counts to settle them.
- Cancelling or editing a placed slip, cash-out.
- Seeing other players' slips. Notifications.

## Anti-goals

- Nothing that resembles real money: no deposits, purchases, prizes or links to
  bookmakers. The UI calls the currency "coins" and says they are virtual.
- A balance that nobody can explain. Every number must follow from stored rows.

## Constraints and facts

- **Odds source:** The Odds API, free plan, 500 credits per month. One call for
  one competition, region `eu`, costs 1 credit per market. Two competitions with the
  markets `h2h` and `totals` every 8 hours cost at most 372 credits per month. It covers `soccer_epl` and
  `soccer_uefa_champs_league`. Its terms allow storing and showing the data in an app.
- Its events have their own ids and team names. They must be paired with our
  matches by competition, kickoff time and team names, with an alias list for
  names that differ. An unpaired match gets no odds and is logged.
- football-data.org stays the source of matches and scores.
- The fetcher runs hourly, so settlement can lag by up to an hour, and odds by up to 8 hours.
- Tracked competitions: Premier League (2021) and Champions League (2001).
- `matchday` alone does not identify a round. Champions League knockout legs
  reuse matchday 1 and 2, and the final has none.
- The active CL season row in production also holds 189 matches of the previous
  season (an existing bug, fixed separately). The game must not depend on it.
- 9 users in production on 2026-12-22.

## Approaches

**Odds source**

1. *The Odds API* — **picked by the owner**: free, but matches must be paired by team name.
2. *football-data.org Odds package*: same request and match ids, no pairing. The
   owner rejected the extra €15 per month on top of the current plan. It remains
   a possible later switch, because the game reads odds only from our database.
3. *Own odds from standings*: rejected, too little data early in a season.

**Bank between rounds**

1. *Accumulates* — **picked by the owner**: matches "grow through winnings", and a
   player who lost everything returns next round. A leader can pull far ahead.
2. *Reset every round*: more even, but winnings cannot be staked again.

**Balance** (builder's call): computed from rounds and slips, never stored as a
mutable number. A corrected score then fixes the balance by itself.

## Rules

Decided by the owner: virtual bank, budget per round, singles and express, the
bank accumulates. The rest was proposed and then approved by the owner.

1. **Separate bank per competition and season.** Winnings do not carry over to a new season.
2. **Budget:** 5000 coins at the start of a season and 1000 more per round. (The 5000
   were added by the owner on 2026-12-23, for the running seasons too.)
3. **Round** = season + stage + matchday.
4. **Opening a round.** After each sync, the fetcher opens the nearest round as soon
   as it has odds. Any other round opens 3 days before one of its matches. (Until
   2026-12-22 every round waited for the 3 days; changed by the owner.) A round opens once and
   grants its budget once. Two rounds can be open at the same time. A match moved
   out of its round therefore never blocks another round. If a match is moved
   earlier, its round opens and grants its budget earlier.
5. **Budgets are the same for everyone**, including rounds a player skipped and
   players who joined later. Rounds finished before launch grant nothing. A
   round that still has a match to bet on after launch grants the full budget.
6. **What can be bet on:** matches of an open round with status SCHEDULED or
   TIMED, kickoff in the future, and all three 1X2 odds present. Goals 2.5 can be
   missing: then only those two picks show a dash and cannot be picked. So does a
   pick worth 1.00 or less.
7. **Slip:** 1 or more picks from the same round, at most one pick per match.
   Several slips per round are allowed, also on the same match. Singles sent
   together are placed all or none.
8. **Stake:** a whole number from 1 up to the available bank.
9. **Odds are fixed** when the slip is placed. If they changed since the page
   loaded, the server rejects the slip and shows the new odds.
10. **A placed slip is final.** The UI asks for confirmation first.
11. **Result:** regulation time (90 minutes + stoppage), the same score the
    prediction game uses. Extra time and penalties do not count.
12. **Payout** = floor(stake × product of odds), at most 1,000,000 per slip,
    but a won or returned slip never pays less than its stake.
    One lost pick loses the slip at once.
13. **Cancelled match:** its pick counts with odds 1.00. If all picks are
    cancelled, the stake returns.
14. **Postponed or suspended match:** the pick waits until the match is played or
    cancelled, with the original odds.
15. **Corrected score:** the slip is settled again. If this makes the bank
    negative, the player cannot bet until it is positive.

## Bank and leaderboard

- `bank = 5000 + sum(round budgets) − sum(stakes) + sum(payouts)`
- `in play = sum(stakes of unsettled slips)`
- `profit = sum(payout − stake)` over settled slips.

The leaderboard ranks by profit, so an open bet does not move a player down.
Columns: place, player, profit, bank, slips won / settled. It lists only
players with at least one slip, and hides banned and deleted users.

## Data model

- `matches`: add nullable `odds_home`, `odds_draw`, `odds_away`, `odds_over_2_5`,
  `odds_under_2_5`. Double chance is computed as a × b / (a + b), not stored. The odds
  sync writes the median price across bookmakers for each outcome. If a refresh
  succeeds and a match has no odds, they become null and betting on it closes.
  If the refresh fails, the last odds stay for up to 12 hours.
- `competitions`: add `odds_synced_at`, the last successful odds refresh. It drives
  both the 8-hour refresh and the 12-hour limit.
- `bet_rounds`: season, stage, matchday (0 when absent, so the
  unique key works), budget, opened_at. Unique by season + stage + matchday.
- `bet_slips`: user, round, stake, payout (null = unsettled), settled_at, created_at.
- `bet_legs`: slip, match, pick, odds copy. Unique by slip + match.

Money is an integer. Odds are Decimal, never float.

## Behaviour of the parts

- **Fetcher**, after matches are upserted: refresh odds if 8 hours have passed,
  open a round, then settle slips. An odds failure must not stop match sync.
  Settlement is a pure function of a slip, its picks and match results. It
  writes only when the payout differs from the stored one, so reruns are safe.
- **Placing a slip** is a server action. It checks the session and all rules on
  the server. Balance check and insert run in one transaction that locks the
  player, so two parallel requests cannot spend the same coins.
- **No odds** (no key, quota used up or API gap): the page says odds are not available.
  No round opens and no budget is granted. Score predictions keep working.

## Screen

New item "Bets / Ставки" in the main navigation, page `/bets`, with a
competition switch and four tabs: Matches, My slips, Leaderboard, Rules.
Rules explains every pick and how bets are counted.

```
 СТАВКИ      [Premier League] [Champions League]
 Банк 2 700     В игре 300     Прибыль +700
 [ Матчи ]  [ Мои ставки ]  [ Таблица ]  [ Правила ]

 Тур 17                               Купон
 AVL – LEE                Сб 12:30 | [Одиночные] [Экспресс]
 [П1][Х][П2] [1Х][12][Х2] [ТБ][ТМ]  | AVL – LEE  П1      2.20 [100] ×
                                    | EVE – SUN  ТБ 2.5  2.10 [ 50] ×
                                    | Всего               150
                                    | Возможная выплата   325
                                    | [ Поставить 2 ставки ]
```

On a phone the slip sits below the matches, and a button that leads to it stays
in view. Picking an outcome adds it to the slip; picking it again removes it. In
"Singles" every pick has its own stake. In "Express" there is one stake, and the
slip asks for two or more matches with one pick each.

"My slips" shows each slip with its picks, stake, odds, state (open, won, lost,
returned) and payout. All texts exist in English and Russian.

## Verification

- Unit tests: settlement (win, loss, cancelled pick, all cancelled, waiting,
  corrected score, cap, rounding), round opening (including moved matches), odds parsing, pairing of matches.
- Tests against a database: parallel slips cannot overspend; changed odds and a
  started match are rejected.
- Manual: both languages, phone and desktop widths, with seeded local odds.
- Before release: a real API response with odds for both competitions.

## Release

`ODDS_API_KEY` is a new secret for the fetcher, locally and on the server. The
owner adds it or approves the change on the server. Merging to `main` deploys to
production, so the merge also needs the owner's explicit yes.

## Left to the builder

File layout, names, exact styling within the existing Stadium components,
query design, and how the leaderboard is computed.
