# Prizes, cups and candies in a league — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.
**Builds on:** the shared league (`2026-12-24-channel-shared-league-design.md`, branch `feat/channel-shared-league`, not merged yet).

## Intent

The admin of a channel, or the owner of any league, gives prizes to make people play and come back. Players see what they play for and who has won.
The admin sees whom to give what, and what is still to be handed over.

## Decided by the owner (2026-12-24)

- The admin of the league writes the prizes and chooses the places that get them. Players see them in the mini app and on the site.
- The admin chooses the period of the prizes.
- Prizes can repeat: every week the same.
- Handing over is tracked.
- Winners get a cup next to their name: gold, silver and bronze for places 1, 2 and 3.
- The admin can also reward somebody from the bottom of the table and chooses the place. That player gets a candy, white with red.
- Cup and candy are drawn in color.
- The table of the mini app is short: about 20 places, one row for the player on the prize place from the bottom, and the place of the person who looks at it.
  A shared place is written as a range, "100–200". A viewer who is among the first or on the prize place from the bottom is highlighted there.
- One player per place, also when players are equal in everything: the one who joined the league earlier stands higher.

Everything else is a proposal of the builder, to be approved together with this document.

## Goals

- Setting up "first place gets a jersey, every week" takes one minute and never has to be repeated.
- After each period the winners are fixed. Nobody has to make a screenshot of the table.
- A winner knows how to get the prize.

## Non-goals

- Delivering or paying prizes, addresses of winners, messages to winners.
- Prizes from Pick The Score itself.
- Prizes in the betting game. Virtual coins must never lead to anything of value.

## Anti-goals

- Anything that looks like gambling: no entry fee, no stakes, no drawing of lots. Prizes go by the table only.
- Winners that change after they were announced.

## Behavior

### Setting up

```
Призы                                             [Неделя] [Сезон] [Свои даты]
Неделя      ☑ Повторять каждую неделю
  Место 1            Джерси
  Места 2–3          Стикеры
  + место
  Приз с конца       место с конца [1]    Пачка конфет
Как получить приз    Напиши @hockey_admin
```

1. The block "Prizes" is for the owner, in "Manage the league". It works in every league: private, public and of a channel.
2. There are three periods: the week, the season and own dates. The owner can use one or several at the same time, each with its own prizes.
3. The week repeats until it is switched off. Without "Repeat every week" it ends after one week. The season and own dates happen once.
   The week and own dates count all tournaments of the league together. A season belongs to one tournament, because the seasons of football and the NHL end at different times:
   in a league with several tournaments the owner chooses which one, and each can have its own season prizes.
4. A prize is a place, or a range of places, and a text of up to 80 characters. Up to 10 prizes for a period, places 1 to 100, no place twice.
   It can have a picture (since 2026-12-27), which the players see with the running prizes. The winners' lists have the text only.
5. **From the bottom:** one more prize, for a place counted from the end of the table: 1 is the last one, 2 the one before.
6. "How to get the prize" is one text for the league, up to 200 characters. Winners see it.
7. Own dates begin today or later and last up to a year. So nobody picks winners of a period that is already known.
8. The week and the season count from the beginning of the current one, also when the prizes are added in the middle.
   Season prizes are tied to the season that is running when they are added. When it is over and the next one is not there yet, they cannot be added.
9. Prizes can be changed while their period runs. The form says that the players already see them.
   From the end of a period its prizes are fixed, also while the last points are awaited: a change made on Monday is for the new week only, and switching the week off
   on Monday does not take the prizes of the last one away. Own dates cannot be moved once they have begun; the contest can only be called off, before its end and without winners.

### What players see

```
[Прогнозы] [Таблица] [Призы] [Правила]

Эта неделя · до 27 декабря
  1 место      Джерси            сейчас @ivan
  2–3 места    Стикеры           сейчас Мария К., @petr
  🍬 последний  Пачка конфет      сейчас @oleg

Победители прошлой недели
  🏆 @petr      Джерси
Призы вручает владелец лиги, а не Pick The Score и не Telegram.
```

10. The mini app gets the tab "Prizes", the league page on the site a section "Prizes" next to the table. Both are there only when the league has prizes or winners.
    On the site the section is for members only, like the table.
11. For each period: the dates, the prizes, and who is on those places now. Below: the winners of the last closed period of each kind.
12. A winner sees "You won" with the prize and "How to get the prize".
13. The texts of the owner are shown as plain text. Addresses in them do not become links.

### Closing a period

14. A period is closed when it is over and all its games have a final state and points. If a game is stuck, it is closed 48 hours after the end without it.
    A postponed game counts in the period it is moved to.
15. The season of a tournament is closed when it has no planned game and the last one was more than 7 days ago. The end of the NHL playoffs is not known in advance.
    For football the end date of the season must have passed too, because there are longer breaks in the Champions League. It is always the season the prizes were added for,
    also when the next one is already loaded.
    A game without a result whose day is more than 7 days ago is no longer planned: a postponed game that is never played must not keep the season open.
16. Closing stores the winners: name, place, prize. Later corrections of scores, names or prizes do not change them.
17. Only players with at least one prediction that counts in the period take part. Hidden and banned players do not.
18. Places are those of the league's table, with its rules for equal points. Players who are still equal are ordered by who joined earlier, as in the channel's table today.
19. A place from the top needs more than zero points. The place from the bottom is counted among those who take part, zero points included.
    When there are so few players that this place already has a prize from the top, there is no candy.
20. If nobody qualifies, the period is closed without winners.

### Cups and candies

21. A cup is given for places 1 to 3 that had a prize: gold, silver, bronze, with the number of the place on it, so that the color is not the only difference.
    Prizes for lower places give no cup. The candy is given for the place from the bottom.
22. They stand next to the name in the table of that league, in the mini app and on the site. They are collected: two gold cups are one cup with "×2".
23. They stay after a player's prize is handed over and after the prizes are switched off. They belong to the league and are not shown in other leagues.

### Handing over

24. The owner has the list "Winners": period, name, place, prize, and a mark "Handed over", with its date. The mark can be taken back. Those still open come first.
25. For a Telegram player with a public username the name is a link to a chat with them. Others have to write first, that is what "How to get the prize" is for.
26. Only the owner sees the marks.
27. A winner who is later hidden or banned stays in the owner's list and disappears from what players see.

### The table of the mini app

```
 1  @ivan 🏆×2          42
 2  Мария К.            39
 …
20  @petr               17
100–200  Аня · ты        3
 …
214 @oleg 🍬              0
```

28. The table shows the first 20 places instead of 100.
29. When the period on the screen has a prize from the bottom, the player who is on that place now has a row of their own at the end. Without such a prize there is no such row.
30. The viewer has a row of their own when they are in neither of these. Nobody is shown twice: in the first 20 or on the place from the bottom the viewer's row is highlighted there.
31. A place is shared when the points and the numbers of exact scores, goal differences and outcomes are all equal, the same things that decide the order today.
    The viewer's own row then shows the range of the group. The rows of the first 20 and from the bottom keep their single numbers, because prizes go by them.
32. The table on the site does not change with this document. For the site the shared league says "top 100 and the own place"; whether it becomes 20 too is the owner's decision.
33. All of it comes from the table that is already kept in memory for 30 seconds, without a query for each player.

## Law and rules

- **Telegram.** Read on 2026-12-24: the terms for mini apps, for bots and for developers, all in full. None of them was seen to have a rule on contests or prizes.
  What binds the feature, from the developers' terms (https://telegram.org/tos/bot-developers):
  - Branding, 8.1 and 5.2: the app has its own branding, uses nothing of Telegram's in its name, description or advertising, and must not look affiliated with or run by Telegram;
    Telegram may demand a change or close it. Hence the line in the tab.
  - Laws, 9: the developer answers for keeping to the laws; Telegram does not check prize rules. Termination, 10, also covers channels connected to the app.
  - Extra rules for users, 11.1, such as rules of a contest, may not contradict Telegram's terms.
  - Crypto, 7: a prize that is a token would fall under its rules (TON only). Pick The Score pays no prizes; the form promises nothing of the kind.
- **Local law.** Not checked by a lawyer. What was found for Russia, in secondary sources only: a contest is unlikely to be gambling when entry is free
  and the prizes are not paid from the players' money. The owner of the league is the organiser and answers for the rules of their country.
- **Our terms** now say that the game has no prizes. New text: Pick The Score gives no prizes; the owner of a league may promise prizes and alone answers for them;
  taking money for taking part is forbidden; bets and coins never lead to prizes. The form repeats the ban on entry fees.
- **The privacy policy** says that we store winners and show them to the players of the league.

## Approaches

**Winners**

1. *Fixed when the period is closed, with a mark for handing over* — **picked by the owner**.
2. *Computed from the table each time.* Less to store, but a corrected score or a hidden player would change last month's winner, and there is nowhere to put the mark.

**When to close** (builder's call)

1. *At the end of the hourly sync, after the points are awarded* — **recommended**. No new timer. A failure there does not stop the sync, and the next hour repeats it.
2. *When somebody opens the page.* No job, but the owner of a quiet league would see winners late, and two visitors could close the same period at once.

## Data

- **Prize period:** league, kind (week / season / dates), dates or the tournament and its season, repeats, until when it is closed.
  One running period of each kind per league (for the season: per tournament). One that has ended stays next to it, unchanged, until it is closed.
- **Prize:** period, places from–to or place from the bottom, text.
- **Award:** league, kind and dates of the period, player, name at that moment, place, from the bottom or not, prize text, handed over at.
  Awards do not depend on the prize periods, so they survive switching them off. They are deleted with the league.
- "How to get the prize" is a field of the league.
- Closing a period and storing its winners is one transaction. A second run finds it closed and does nothing.
- Days are those of the present tables: the NHL's own date for NHL games, UTC for football. The league's table gets one more period, "from–to", in both places where it is computed.

## Order of work

Starts when the shared league is merged: prizes belong to its league and its single table. It goes in two steps, each safe to deploy:

1. Setting up, the tab and the section, the short table of the mini app, the new texts of the terms.
2. Closing, winners, cups and candies, handing over.

Step 2 has to be out before the first week with prizes ends; otherwise that week is closed later, from the same data.

## Not included

Winners in the channel's posts, a mark "handed over" visible to players, repeating own dates or months, several contests with own dates at once,
cups for periods before this feature.

## Verification

- Unit tests: which places win with 0, 1, 2 and 100 players; ranges; the place from the bottom; equal points; zero points; when a week, own dates and a season are over, in football and in the NHL.
- Database tests: closing twice gives one set of winners; a late score inside 48 hours; a stuck game; a postponed game; a repeating and a single week; prizes added in the middle of a week; prizes changed and switched off between the end and the closing; a season closed after the next one was loaded;
  hidden, banned and removed players; the same winners in a channel league for Telegram players and members; only the owner sets up and marks.
- The short table: the viewer in the first 20, in the middle alone, in the middle with equals, on the place from the bottom, not playing; fewer than 20 players.
- By eye: the tab and the section, cups and candy in the light, the dark and a loud scheme of the mini app, long names on a phone, both languages of the site.

## Left to the builder

Exact texts, the drawings, layout within the present components, query design, file layout.
