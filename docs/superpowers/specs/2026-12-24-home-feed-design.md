# One home page for all sports — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.

**Intent.** The game has several sports now, but the home page shows football only. The player should see the matches he wants, of any sport,
and reach the statistics of a match from the league pages too, not only from the home page.

## Approaches

| Way | Trade-off |
| --- | --- |
| **A. Settings on the home page itself** (picked by the owner) | The player sees why these matches are shown and changes it with one tap. One more row above the matches. |
| B. A separate "My matches" page | A cleaner home page and more room, but the settings are hard to find. |
| C. Only stars on leagues and teams | The least work, but a newcomer does not see how to change the feed. |

The owner also decided that the player chooses **both** by tournament and by team.

## 1. What the home page shows

A match is shown when its tournament is on **or** one of its teams is a favourite. So with NHL off and one NHL team marked, only the games of that team are shown.

- By default every tournament is on and no team is marked. A tournament added later is on for everybody.
- NHL has about 50 games a week and would push football out. So the page takes the nearest 5 matches of each tournament that is on, plus the nearest 10 matches of the favourite teams. Together they are sorted by time, each match once.
- The same rule selects the live matches. Recently finished: 2 of each tournament and 5 of the favourite teams.
- "Next pick" goes through all these matches, football and NHL in one queue.
- Nothing to show: a text says so and points to the settings above it.

## 2. The settings row

```
My matches
[✓ Premier League] [✓ Champions League] [  NHL ]  [★ Teams: 2]
```

- A tap on a tournament changes the feed at once and is saved to the account, so a phone and a computer show the same.
- "Teams" opens a list under the row: search, then the teams by tournament, each with a star. A football team that plays in both tournaments is listed once.
- The page of a match has a star at each team as well. On the home page a favourite team has a small star at its name.
- When saving fails, the switch goes back and an error is shown.

## 3. The look

- Neutral colors, as now, and our logo in the original red instead of the football green. Only the home page changes; league pages keep their colors.
- Each match says which tournament it belongs to, with the logo of the tournament.
- An NHL card on the home page also says that regulation time counts: the player does not see the NHL rules there.
- Total points, points of the week, streak and hit rate count every sport.

## 4. Statistics of a match

- Every match card, on the home page and on the pages of the leagues, gets a visible "Statistics" button. The link in the head of a card stays.
- NHL gets its own match page, `/nhl/game/<id>`, with the same parts as the football one: teams and form, the prediction, predictions of other players, last five games, games between the two teams this season.
- NHL form is counted by the final result, with a mark for overtime and shootouts. Points are still counted by regulation time.
- Everything comes from games already in our database. No new requests to outside services.

## How

- The choice is stored in three new columns of `users`: tournaments that are off, favourite football teams, favourite NHL teams. The migration only adds columns with an empty default, so a rollback stays possible.
- The server checks what it is sent: known tournament codes and existing teams only.
- The football and NHL cards and the parts of the match page are reused, not copied.

## Not included

Notifications, favourite teams in the tables and in bets, Russian names of teams (search works by the English names we have),
a preview picture for links to NHL games, more than one season of games between two teams.

## Checked by

Tests for the selection rule (tournament off, team marked, both, nothing chosen, NHL not pushing football out), for saving the choice, and for the joint statistics;
the browser in both themes and languages, on a phone and on a computer.
