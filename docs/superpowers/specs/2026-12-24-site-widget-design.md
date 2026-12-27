# A league as a widget on another website — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.
**Builds on:** `2026-12-24-channel-shared-league-design.md`, `2026-12-24-miniapp-look-design.md`, `2026-12-24-league-prizes-design.md`.

## Intent

The owner of a league puts it on their own website with one line of code. Visitors of that website make predictions right there, without
leaving it and without an account. The paying customers will be owners of channels and of websites; this is the product for the second group.

## Decided by the owner of Pick The Score (2026-12-24)

1. The widget takes predictions, it does not only show the league.
2. A visitor enters only a name and a unique tag. No password and no sign-in.
3. Nobody creates a league for the widget. The owner of a league **switches the widget on in a league they have**.
4. Prizes are for those who agreed to enter an email.
5. A frame with a small script of ours (see Approaches).
6. Confirmed as a whole ("everything is right"):
   - The email can be given at once or later, until the end of the prize period. When a player without an email stands on a prize place, the
     prize goes to the next player who has one. Players with an account and from Telegram get prizes as before.
   - Only the owner of the league sees an email, and only a winner's. The owner writes to the winner. No confirmation letters.
     One email is one player in a league. (How this is kept changed after the check of this design, see "Tables and prizes", 3.)
   - The owner names their websites. The widget opens on no others.
   - Russian or English, chosen by the owner of the league.
   - The width follows the place on the page, the height follows the content. On phones too.
   - The colors and the banner are those of the league. The settings of the look open for every league with a widget.
   - A small link "Pick The Score" at the bottom. Free for now.
   - Any league: private or public, of a channel or not, NHL and football.
   - The table of an ordinary league, for its members only until now, becomes visible to everybody on the website. The owner is warned,
     the members see a note on the page of the league, and the privacy policy says it.

Everything else is a proposal of the builder, to be approved together with this document.

## Goals

- From "switch on" to a working widget on a website in under five minutes, without a programmer.
- A visitor saves the first prediction in under a minute.
- One league, one table: widget, site, channel and mini app show the same players and points.
- A busy website cannot take down the site and the mini app.

## Non-goals (first version)

- Coming back with the same tag on another device. The browser is the player.
- Signing in with an account or Telegram inside the widget, joining a widget player to an account.
- The advertising banner of the mini app (PR 74): it stays in the mini app, the widget does not show it.
- Payment, virtual bets, statistics for the owner.
- A widget with a single match, own texts, own CSS, a choice of blocks.
- A plain frame without the script, for website builders that forbid scripts.
- Website builders that put foreign code into a frame of their own (Wix, Google Sites). Every frame around the widget must be a named website, and theirs is not.
  The owner's page says so. Builders that put the code into the page itself work.

## Anti-goals

- Opening any page but the widget's to framing.
- An email that leaks: to other players, to the website around the widget, or to us as a way to sign in.
- Anything of a signed-in session of pickthescore.app being usable from the widget.

## Approaches

1. *A frame and a small script* — **chosen by the owner**. Our page in a frame, so styles of the website cannot break it and the screens of the
   mini app are reused. The script sets the height and keeps the player's key in the storage of the website itself. Safari wipes what a frame
   of another site stores when the browser quits (webkit.org/tracking-prevention), but keeps what the website stores, for 7 days since the last
   visit. The price: other scripts of that website can read the key and predict for the player.
2. *A frame alone.* Works where scripts are forbidden and hides the key, but the height is fixed and older Safari forgets the player.
3. *A script that draws into the page.* Looks native, but the website's styles and scripts can break it, and all screens would be written again.

## Behavior

### Switching on

The league gets a tab "Website", `/league/<id>/widget`, for the owner only, beside the tab "Telegram" of PR 75, which has to be merged first.
So the league page does not grow. The tab has:

1. **Websites.** Up to 5 addresses. Any form is accepted (`site.com`, `https://www.site.com/news`); the host is kept. `site.com` and
   `www.site.com` count as one. Other subdomains are named separately. Only https. The first saved address switches the widget on.
2. A warning above the button, before it is on: everybody on these websites will see the names and points of the players of this league.
3. **Code.** One line with a "Copy" button, and a switch for the language of the widget, which changes the line:
   `<script src="https://pickthescore.app/widget.js" data-league="<id>" data-lang="ru" async></script>`
4. **Look.** The present settings of the look. For the league of a channel a link to the tab "Telegram", which already has them.
5. **Players from the website.** The newest 100 and the best 100, with the present "Ban" action. For the league of a channel they are in the
   present list of players on the tab "Telegram", and here is a link.
6. **Switch off**, with a question. It removes the addresses. The widget disappears from the websites. Players and points stay.

The league of a channel shows only the games posted in the channel, as everywhere. The page says so while no channel is connected.

### The widget

```
┌──────────────────────────────┐
│ [logo]  Hockey league        │
│ [Picks] [Table] [Prizes] [Rules]
│ today                        │
│ Bruins    [3] : [2]  Rangers │
│ [ Save ]                     │
│        Pick The Score        │
└──────────────────────────────┘
```

1. The screens are those of the mini app: header without "Subscribe", picks, short table, prizes (when there are any), rules.
2. **Games.** Of a channel league: as in the mini app. Of another league: the games of its tournaments that start within 7 days, or, when there
   are none, those of the nearest day with games; then those in play; then those of the last 7 days. The first 10 open games are shown, the rest behind
   "Show more". Past games are behind a button too. Otherwise a week of the NHL makes a frame of several thousand pixels in somebody's page.
   The save button stands under the open games and does not stick: a frame as high as its content has no bottom edge on the screen.
3. A league with several tournaments has one list by time; each row names its tournament. The table is the sum, as on the site.
4. **The first save** opens a form in place: name, tag, email ("only if you want prizes"). Under it: everybody sees the name and the tag in the
   table; the email is seen only by the owner of the league, and only if you win; a link to the privacy policy. One button saves the player
   and the picks together. A taken tag is said at the field and nothing typed is lost.
   The email field is shown only while the league has prizes.
5. **Name:** 1 to 32 characters, cleaned like a Telegram name (`playerName`), so it cannot start with "@". **Tag:** the rules of a username (`a-z0-9_`, 2 to 32).
   It is the username of the player: unique on the whole of Pick The Score. So nobody can take the tag of a member of the site, and one check does for both.
6. In every table the player is "Mark @mark77". `unlinked` in `channelTexts` already keeps the "@" inside a name from becoming a mention in a post.
7. **Prizes tab.** A player without an email sees "Enter an email to get prizes" with the field. It can be changed later, not shown again: the server
   only says that there is one. A winner sees what the mini app shows, with "The owner of the league will write to your email".
8. A player the browser forgot is a new visitor and needs a new tag: the old one stays taken, and the old player stays in the table. The form says that the tag lives in this browser.
   The same email can be entered again.
9. Without a look of the league the widget is light, whatever the system of the visitor prefers: most websites are light.
10. A widget that is switched off, or stands on a website that is not named, takes no place on the page. The script writes one line to the console, for the owner.

### Tables and prizes

1. A widget player is in the table of the league from the first saved pick, on the site, in the channel, in the mini app and in the widget. Not in the
   tables of the whole site, football or NHL, not in "how others picked" on the page of a match, and not in the list of members. They do not count towards the 100 members.
2. The places for prizes are counted among those who can get one: everybody but widget players without an email. So a cup of the first place can stand beside
   the third row of the table. The Prizes tab says why.
3. The same email may be entered by several players; nobody is told. When prizes are counted, only the best placed of them takes part. A refusal ("this email is taken") would tell strangers who plays here, and
   would let anybody block the prizes of a person by typing their address first.
4. An email counts when it is there at the moment the winners are fixed: within an hour after the last game of the period has its points. It is copied to the award then, so a later change
   cannot redirect a prize that is won.
5. The list of winners for the owner shows this email as a link that opens a letter.
6. Banning works as for others. A banned widget player leaves the table and can no longer save. A new tag is then possible; this is the known price of decision 2.
7. The league page tells its members on which websites its table can be seen.

## Data

No new table. A widget player is a row of `users`, like a Telegram player, because predictions, awards and bans refer to users.

| Column | Meaning |
|---|---|
| `users.widget_league_id` | The one league of this player. NULL: not a widget player. Deleting the league deletes the player (cascade), and with it predictions and email. |
| `users.widget_name` | The name. `username` is the tag. |
| `users.widget_key_hash` | SHA-256 of the key, unique. |
| `users.widget_email` | For prizes. Not unique. Never `users.email`: that one signs in and resets passwords. |
| `prize_awards.email` | The email of a widget winner as it was when the winners were fixed. |
| `private_leagues.widget_sites` | Hosts. Empty: the widget is off. |

- `siteAccountWhere` also leaves out widget players, and the tables of the whole site use it for football too.
- The table of an ordinary league is counted in memory from all predictions of its members, for at most 100 players. A league that has widget players gets its table from
  one query instead, on the basis of `prizeRepository.ranking`, kept for 30 seconds like that of a channel league. Its page shows the first 100 rows and the
  own row. The order and the points are the same as before; a test compares both ways.
- The public name of the league in the code is its id. It opens nothing by itself: joining without the invite link needs `is_public`, everything else a session.

## Security

1. **Framing.** `/widget/<language>/<id>` alone loses `X-Frame-Options: DENY`. It answers with `Content-Security-Policy: frame-ancestors` and the hosts of this league, read from the database
   at each request, by a `proxy.ts` that runs for `/widget/*` only. Unknown league, widget off, banned owner or an error: `'none'`.
2. **The key.** 32 random bytes, made in the frame, kept by the script in the storage of the website, sent as an `Authorization` header. The frame makes it, not the server, so that a repeated first save after a lost
   answer finds the same player and does not say "tag taken". The server keeps only the hash.
3. **Messages between script and frame** are checked on both sides: the script by the frame's window and our origin, the frame by its parent. The frame sends the key to the origin of the parent only.
4. **The API of the widget** (`/api/widget/<language>/<id>…`) reads no cookies, so a signed-in session means nothing there. No answer contains an email or a user id. It is not open to other origins.
5. **Limits.** Per address: 60 new players an hour; a phone operator or a bar puts many people behind one address, and it is the email that guards the prizes. Per player: 60 requests a minute, as in the mini app. Per address without a key: 300 a minute, because many phones share one address.
6. A website from the list can cover the widget and make its visitor click. All it can reach is that visitor's picks in this league. Accepted.
7. Names, tags, emails and hosts are checked by the server; a host goes into a header, so it is taken from `URL.hostname` and must match a strict pattern.

## Load

One container with 1 CPU; measured for the mini app: about 8 visits a second with a reserve. A widget is loaded by every visitor of a page, not only by players. So:

- The frame loads only when the visitor scrolls near it (`loading="lazy"`).
- What is the same for everybody without a key (league, games, table, prizes) is kept for 30 seconds in the app.
- `widget.js` is a small file with an hour of browser cache.
- One address loads 60 widget pages a minute, or a single visitor could use up the ceiling of a league.
- Each league has a ceiling of widget page loads a minute. Above it the widget stays away from the page, like one that is switched off, so the site and the mini app go on.
  The number comes from a load test of the finished widget, which is part of this work.

Measured on 2026-12-24 on the Mac, production build, a league with 10,000 widget players and a million predictions, 16 requests at a time:

| Visit | Per second on the Mac |
|---|---|
| Widget, only looks (page and league) | 371 |
| Widget, a player who opens the table | 229 |
| Mini app (page, league and table) | 257 |
| First save of 5 picks | 744 |

The mini app was estimated earlier at 11 visits a second on the server. In the same proportion the server carries about 16 widget visits a second, or 11 with a reserve.
The ceiling is 300 page loads a minute for a league, 5 a second. This is an estimate, not a test on production.

A cache at Cloudflare would carry much more. It is a change of its settings, so it is a separate decision of the owner.

## Texts that change

- Privacy policy: name, tag, email and what it is for, who sees them, the key in the storage of the website, the table on websites.
- Terms: the owner of a league answers for the website and for the prizes; one person plays once in a league.
- The landing page says "coming soon" about widgets with a match card as the example. It gets a true text: a league on your website.
- The widget needs the texts of the mini app in English, and a few of its own in Russian: the present ones speak of Telegram and of the channel.
  Team names in Russian stay as they are; in English the names of the leagues' data.

## Verification

- Unit tests: hosts from what an owner may type; the choice of games; the names in posts.
- Database tests: a first save makes one player, also when repeated and when two come at once; a taken tag; a wrong key, a key of another league; a banned player; closed games;
  one table for members, Telegram and widget players; prizes skip those without an email and count one email once; a changed email does not redirect a prize; deleting a league removes its widget players and nobody else; tables of the whole site without them.
- Headers: only `/widget/*` can be framed, and only by the named hosts.
- By eye, in a page of another origin: phone and desktop width, both languages, with and without a look, football and NHL, an unnamed website.
- A load test on the Mac, compared with the numbers of the mini app.

Not possible here: a real website, real Safari on an iPhone, letters to a real winner.

## Left to the builder

File layout, how the screens of the mini app are shared, query design, exact texts, styling with the present components.
