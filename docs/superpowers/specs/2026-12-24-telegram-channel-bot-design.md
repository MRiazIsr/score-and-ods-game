# Prediction league in a Telegram channel (bot and mini app) — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.

## Intent

The admin of a Telegram channel runs a score prediction contest for the subscribers
without doing the work: a bot posts the games, a mini app takes the predictions, and
the bot posts the results and the table.

**Why:** channel admins are the customers. The owner wants them to come and, later, to pay
for the bot. The first version has to show that an admin wants to keep it.

## Goals

- An admin connects a channel in a few minutes, without help from us.
- A subscriber goes from the post to a saved prediction without a sign-up form.
- The table in the channel shows players by their Telegram names.
- The admin chooses: all games, or only selected ones.
- The admin sees how many people play. That number is what we will sell.

## Non-goals (first version)

- Taking payments, plans and limits by plan.
- Football. The first channels write about the NHL.
- An own bot with the channel's name and picture for each admin. A candidate for a paid plan.
- Groups and supergroups, comments, reminders in private messages.
- Linking a Telegram player to an existing account of the site.
- English posts and an English mini app.

## Anti-goals

- Drawing the subscribers away from the admin. The mini app has no menu of the site, no other
  leagues, no general table and no invitation to register.
- Anything that looks like gambling: no coins, odds, bets, bookmakers or prizes from us.
- Selling inside Telegram. The bot and the mini app name no price and have no payment link.
- Two identical posts in a channel. A missed post is better than a duplicate.

## Decided by the owner

- The customer is the channel admin; payment comes later and is taken **on the website**.
- The first channels write about the **NHL**.
- The league is created on the website. A prediction belongs to the player's Telegram profile, and the table shows it.
- The mini app lives **inside the existing application** (approach 1).
- The admin chooses the time of the posts and the time zone, and sees the same moment in their own time zone (2026-12-24).
- football-data.org allows a paid product, and club crests may be used. (Neither matters for an NHL-only version.)

Everything else below is a proposal of the builder, approved together with this document.

## Constraints and facts

**Telegram** (docs read on 2026-12-24)

- A `web_app` button works only in a private chat with the bot. A channel post needs a `url` button with
  a direct link: `https://t.me/<bot>/<app>?startapp=<code>`.
- `initData` is signed with HMAC-SHA-256 by a key made from the bot token, and has `auth_date`.
- **Not confirmed by the docs:** that `initData` has the `user` when the app is opened by a direct link from a channel. See "First step".
- `KeyboardButtonRequestChat` in a private chat lets a person pick a channel, requires that they have given admin rights,
  and grants the bot the requested rights. The bot gets a `chat_shared` message with the channel's id.
- `setWebhook` has a `secret_token`, sent back in the header `X-Telegram-Bot-Api-Secret-Token`.
- A message has at most 4096 characters. Limits: about 1 message a second in a chat, 30 a second in total.
- Digital services sold inside Telegram must be paid in Telegram Stars.

**Our side**

- The NHL section (`2026-12-24-nhl-section-design.md`) gives games, predictions, points and the hourly sync.
  Its first pull request must be merged before this work starts. Points count by the **regulation** score.
- One container with 1 CPU and 768 MB runs the site and the fetcher. Scheduled work runs in the fetcher, which starts once an hour at no fixed minute.
- Every page is sent with `X-Frame-Options: DENY`. Telegram Web opens mini apps in a frame.
- `users.telegram_id` exists and is unused. Three old accounts have only that; they come back to life when their owners open the mini app.
- Private leagues are football-only and hold up to 100 members. Both are wrong for a channel.
- `nhlRepository.scoreFinished` reads every scored prediction of the season each hour, and `scoreboardRows` loads all rows
  into memory. Both have to become SQL queries first.

## Approaches

1. *Mini app and bot inside the existing application* — **picked by the owner**. One scoring code, one server, one database.
   If the site is down, so is the bot.
2. *A separate service.* Survives a failure of the site, but needs a second deployment and a data exchange with the site.
3. *The current site opened inside Telegram.* Least code, but the subscriber sees bets, the general table and other leagues,
   so the admin would hand the audience over to us.

**The league itself** (builder's call): a new kind of league with its own tables, not an extension of `private_leagues`.
A private league has an invite link, a football competition and a list of up to 100 members, and a channel league has none of them.

## How it works

### 1. The admin connects a channel

1. On the site, a signed-in player opens "League for a channel" from the leagues page, and enters a name, the way games are chosen,
   the time zone of the channel and the times of the two posts.
2. The page shows a button "Connect a channel". It opens the bot with a one-time code that lives for one hour.
3. The bot answers with one button, "Choose a channel". Telegram shows only channels where this person may add admins, and gives the bot the right to post.
4. The bot binds the channel to the league and says so. The page on the site shows the channel's name.

```
 Часовой пояс канала   [ Москва (UTC+3) ▾ ]
 Пост с играми         [ 12:00 ]    у тебя это 11:00, Иерусалим
 Пост с итогами        [ 09:00 ]    у тебя это 08:00, Иерусалим
```

The time zone is preset to the one of the admin's browser, the times to 12:00 and 09:00. The hint "for you it is" is shown when the
browser's time zone differs from the chosen one. The zone is stored by name (Europe/Moscow), so summer time does not shift the posts.
All of this can be changed later, and applies from the next post. A change never sends a post at once: if the new time has already passed today,
the next post comes tomorrow. The same goes for the results. The page says when, and "Post now" covers the games until then.

One channel has one league at a time. One player can have up to 3 channel leagues. A channel that is bound to a league of another
player is refused, and the bot explains why. The bot checks with Telegram that the person really is an admin of the channel.

If the bot is removed from the channel or loses the right to post, the league becomes "disconnected": posts stop, nothing is lost, and
the page on the site offers to connect again. The same or another channel can be connected. This is also the way to change the channel:
the page of a connected league says so, and so does the bot when a channel is taken.
After a refused post the bot asks Telegram for its own right, and only a clear "no" makes the league "disconnected".
The title and the username of the channel follow Telegram's answer to each sent post.

### 2. The bot posts the games

```
🏒 НХЛ · игры 27 декабря

02:00  Бостон – Айлендерс
03:00  Рейнджерс – Тампа-Бэй
05:00  Эдмонтон – Калгари

Время: Москва. Считаем счёт основного времени, без овертайма.
[ Сделать прогноз ]
```

- One post a day at the time chosen by the admin. Not one per game: there can be 11 games on one evening.
- The post has the games that start between this post and one hour after the next scheduled one, have not started and were not posted before.
  The extra hour gives everybody time to predict a game that starts right after a post.
  This works for any time and any time zone, and no game falls between two posts. No games, no post.
- *All games* mode takes all of them. In *selected games* mode the admin ticks games of the current and next week on the site, and only those are taken.
- Times and dates in the post are in the channel's time zone, which is named in the post. If the games fall on two dates, the title has both ("игры 26–27 декабря")
  and the games are grouped by date.
- The page on the site shows which games the next post will have. So the admin sees at once if the chosen time is too close to the start of the games.
- A game ticked after the time of the day's post is not posted by itself. "Post now" sends it.
- "Post now" sends the games up to the next scheduled post, also when today's post already went out: then it is a second post of the same day.
  If there are none, it takes the first following day that has games, up to 7 days ahead, and the scheduled post of that day is then not sent again.
  With no games in 7 days the page says so. A second click never sends anything else.
- Only a posted game belongs to the league. So points start with the first post, and nobody joins with an advantage.
- After the post, its set of games no longer changes.
- A posted game that moves to another date stays in the league with its predictions, and the mini app shows the new time.
  It is not posted again. The results of its post say "перенесён", and its points come into the table when it is played.
- Team names are Russian, from a fixed list of the 32 teams kept in the code.

### 3. The subscriber predicts

```
 Канал «Хоккей ночью»                [Подписаться]
 [ Прогнозы ]  [ Таблица ]  [ Правила ]

 Бостон – Айлендерс        02:00      [3] : [2]
 Рейнджерс – Тампа-Бэй     03:00      [–] : [–]
 Эдмонтон – Калгари        3:3 (4:3 Б)    твой 2:2  +2
 [ Сохранить ]
```

- The button opens the mini app on this league. No registration: the player is recognised by the signed Telegram profile.
- Before the first save, the app says: "Your Telegram name will be shown in the channel's table". Saving is the consent.
- The list has the posted games that are open, and below them the finished ones of the last 7 days with points.
- A prediction can be changed until the game starts. The server checks the start time.
- A player has one prediction per game. In two channels with the same game it counts in both, once the player has saved in both:
  in the second channel the existing predictions are filled in, and "Save" sends them.
- Anyone who has the link can play, also a person who is not subscribed. A forwarded post then brings the admin new readers.
  "Subscribe" is shown only for a public channel, because a private one has no address.
- Game times are in the time zone of the player's device.
- The whole app is in Russian and follows the light or dark theme of Telegram.

### 4. The bot posts the results

```
🏒 НХЛ · итоги 27 декабря

Бостон – Айлендерс     3:2
Рейнджерс – Тампа-Бэй  1:1 (2:1 ОТ)
Эдмонтон – Калгари     3:3 (4:3 Б)

Лучшие: @ivan +6, Мария К. +5, @petr +4

🏆 Таблица
1. @ivan      42
2. Мария К.   39
3. @petr      37
…
Играют: 214
[ Вся таблица ]
```

- One results post a day, for all games posted that day. Its time is the first results time chosen by the admin that comes at least 2 hours after the start of the last game
  (the start as it was in the post, so a game moved by a month does not hold the results back).
  If a game is still being played then, the post waits until all are finished, cancelled or postponed, but at most 6 hours.
  It also waits until the points of the finished games are awarded, within the same 6 hours.
  After that it is sent with whatever is finished. A game that ends later still counts in the next table.
- Top 10 of the league, up to 3 best players of these games (only with points), and the number of players.
- If nobody predicted, the post has only the scores.
- A score corrected later changes the table, not the old post.
- "Вся таблица" opens the mini app on the table.

## Rules

1. **Points:** 3 exact score, 2 goal difference, 1 outcome, by the regulation score. Same as the NHL section.
2. **Table:** the sum of points over the posted games of the league. Ties are ordered as in the site's tables:
   exact scores, then goal differences, then outcomes. It covers the current NHL season; a new season starts from zero.
   The mini app shows the week and the season: the top 100 and the player's own place. Its table can be 30 seconds old; a hidden player is gone at once.
3. **Player:** someone who saved at least one prediction in the league's mini app.
4. **Name:** `@username`, otherwise first and last name. It is refreshed every time the player opens the mini app.
5. **Hidden player:** the admin can hide a player from the table, for a rude name or cheating, and show them again. A hidden player can still predict.
6. **Telegram players on the site:** an account that has only a Telegram profile (no email, no Google) is not listed in the site's NHL table,
   whatever its username or football predictions. The football tables do not change.
7. **Banned or deleted** accounts cannot predict and are in no table.
8. **Deleting a league** on the site stops the posts and removes the league. The players' predictions stay.
9. **Free test:** the site page says "free during the test", so that a later price is no surprise.

## What the admin sees on the site

Name, state of the connection, the way games are chosen, the time zone and the times of the posts, the games to tick, the games of the next post, "Post now",
the last posts with their state, the number of players and of predictions per post, the players with "Hide", and "Delete".
The players: first the hidden ones and the top 100 of the season, because these names are public, then the 100 newest of the others.

## Data model

New tables; names are the builder's choice.

- **Channel league:** owner (site user), name, mode (all / selected), time zone, times of the two posts, Telegram chat id (unique, 64-bit), channel title and username,
  state (not connected / connected / disconnected), public code for the link, created at.
- **Connection code:** hash, league, expiry, used at.
- **League games:** league + NHL game; selected by the admin or added by a post, and the post it was in.
  Results are collected by that post, because the date of the game itself can change.
- **League players:** league + user, display name, hidden, joined at.
- **Posts:** league, kind (games / results), the scheduled day in the channel's time zone, state, message id, sent at.
  Unique by league + kind + day + part: a day can have an additional games post.

A Telegram player is a row in `users` with `telegram_id`, a generated username and no email. Predictions stay in `nhl_predictions`.

## Behaviour of the parts

- **Mini app requests** carry the signed `initData` in a header. The server checks the signature and refuses data older than 24 hours
  with "Open the app again". There is no cookie and no site session, so the site's sign-in is not touched and Telegram Web works.
- **Mini app page** may be framed only by Telegram Web. All other pages keep `DENY`.
- **Webhook** accepts only requests with the right secret header. It answers quickly and never fails on an unknown update.
- **Posting** is a small script of its own, started by a new timer every 5 minutes, so a post comes out within 5 minutes after the chosen time.
  (The hourly fetcher would be up to an hour late.) The scores still come from the hourly sync, so the results can wait for them. The post's row is written before sending.
  A clear refusal by Telegram releases it for a retry in the next run. After a timeout the result is unknown, so it is not repeated, and the admin page says so.
  The games join the league before sending and stay in it after a timeout, so the button of a post that did arrive always works. A clear refusal takes them out again.
  A failure in one channel does not stop the others.
- **Names** from Telegram are untrusted text: escaped in posts and pages, and cut to a sensible length.
- **Limits** on requests are counted per Telegram player, not per address: many phones share one.
- **Size to hold:** 5000 players in one league. Tables are computed in SQL. The mini app keeps each table in memory for 30 seconds,
  so many players opening it after a results post share one query. The posts read the database.
- **Privacy page** gets a paragraph: we store the Telegram id and name of a player and show the name in the channel's table.

## First step: a throwaway check

Before any product code, with a test bot and a private test channel. The app runs on the developer's machine with a local database,
and a temporary HTTPS tunnel makes it reachable. The production app never gets the test bot's token. The owner creates the test bot and
the channel, keeps the token in the local `.env`, and opens the app on the devices.

1. A direct link from a channel post gives a signed `user` on iOS, Android, Desktop and Web.
2. Choosing a channel gives the bot the right to post and the channel's id.
3. Cloudflare lets Telegram's requests through to the production site. No deployment is needed: the test bot's webhook is pointed at an address that does
   not exist there, and Telegram reports the error. 404 means the request reached us, 403 means it was blocked. Then the webhook is removed.

If (1) fails, the button opens the private chat with the bot instead, and the bot answers with a `web_app` button. The docs confirm that
this one passes the user. It costs the player one more tap; the rest of the design stays.

## Release

- The new timer is a server unit. The deploy workflow installs units, and gets one more line to enable it.
- Starts after the first NHL pull request is merged. Split into pull requests that are each safe to deploy; until the bot token is set, the feature is hidden.
- The owner creates two bots in BotFather, a test one and the real one, registers the mini app, and adds the token and the webhook secret to GitHub and the server.
- Football, bets, private leagues and the site's sign-in do not change.

## Open before the first payment

- Terms of the NHL API and the use of NHL logos in a paid product. The API is undocumented. The first version uses team names only, no logos, in posts.
- Telegram's rules read in full for a service that is paid for outside Telegram.
- Telegram's rules and local law, if admins want to give prizes.

## Verification

- Unit tests: signature check (valid, forged, old), choice of the games of a post and of the posting times (Moscow, Vladivostok, New York, around midnight, a change to summer time,
  a changed posting time, no game lost or posted twice),
  both post texts (11 games, long and hostile names, no players, overtime and shootout).
- Database tests: a second run sends nothing twice; a timeout is not repeated; a game that has started is refused; a code works once;
  a channel cannot be taken by another player; the table counts posted games only; 5000 players stay fast.
- Manual, with the test bot: the whole path on iOS, Android, Desktop and Web; removing the bot from the channel and connecting again.

## Left to the builder

File layout, names, exact texts, styling within the Stadium components, query design, and the split into pull requests.
