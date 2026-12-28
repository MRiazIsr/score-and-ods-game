# One page for every tournament

Approved by the owner on 2026-12-27.

## Why

The Premier League, the Champions League and the NHL have different pages, lists and match cards, so every new league needs its own setup. They become one set of components. A league differs from another by data only.

## What the player gets

Every tournament has the same page, `/competition/<code>`, e.g. `/competition/PL`:

- a header with the logo and the name, the same on every tab;
- tabs: Matches, Bets, Table;
- on Matches: a strip of rounds (a matchday, a stage or a week), then the matches by day in two columns, the played ones folded while others are still ahead;
- one match card for all sports, with the form of the teams.

Bets and Leaderboard stay in the menu too and use the same components.

## How it is built

- `TOURNAMENTS` stays the one list. A new football league is a record there, plus its odds key in the fetcher.
- What differs by sport is data: the rule of the score, the bet markets and their rules (`sport.<sport>` in the messages, a table in `TournamentBoard.tsx`), the source of the matches (`tournamentRounds.ts`).
- `MatchView` is a match of any sport for a card. The home page and the lists of all leagues use it.
- The round is in the address and the server renders it, so there is no spinner on arrival and "Back" returns to the same round.

## Approaches

- **Tabs on every league (picked).** All about a league is in one place. The bets and the table can be reached in two ways, as with the NHL before.
- Only matches on the page of a league. Less code, but the NHL loses its tabs.

## Not touched

Private leagues, the mini app, the widget, the page of a match, the scoring rules. The page of a channel league shows its games with the common card, without the form.

## Old addresses

`/competition/2021`, `/competition/2001`, `/nhl`, `/nhl/bets` and `/nhl/scoreboard` redirect. `/nhl/game/<id>` and `/match/<id>` stay.
