# A channel league is a league of the site — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.
**Builds on:** `2026-12-24-telegram-channel-bot-design.md`, `2026-12-24-private-leagues-design.md`, and the public leagues work
(branch `feat/public-leagues`, not merged yet).

## Intent

The league of a Telegram channel now lives apart from the leagues of the site: other tables, other page, not in the list "Leagues".
The admin cannot see how the two belong together, and cannot find where to choose the games.

After this change there is one thing, a league. A channel is a way to play it.

## Decided by the owner (2026-12-24)

- Creating a league for a channel also creates a private league.
- It is **one shared league with one table**: subscribers play in Telegram, members play on the site.
- Points count only for the games posted in the channel. The limit of 100 members does not apply to such a league.
- Private and public leagues are built in another session. This work starts from its result.
- The league of a channel may be not public.
- Leagues get bans: a banned player cannot come back, and 10 strikes ban on the site. See `2026-12-24-league-bans-design.md`.
- Later, leagues should also be embeddable in other websites as widgets. See "Future extension".

Everything else is a proposal of the builder.

## Goals

- Right after creating the league the admin sees where to choose the games.
- The league is in the list "Leagues" and opens like any other: name, pictures, invite link, table.
- The place of a player is the same in the channel, in the mini app and on the site.

## Non-goals

- Connecting a channel to a league that already exists. Its points count all games, and the channel would change its history.
- Football in a channel. It stays NHL only.
- Joining a Telegram player and a site account into one. A person who plays in both places is two players.

## Anti-goals

- Drawing the subscribers to the site: the mini app gets no link to the site and no invitation to register.
- Two different tables for one league, anywhere.

## Behavior

### Choosing the games

1. The page of a channel league always has the block "Games", also before a channel is connected. It stands right after the block "Channel".
2. Mode "Selected": the ticks for this and the next week, as now.
3. Mode "All games": one line, "The bot posts every NHL game", and the button "Choose the games myself". It switches the mode and shows the ticks.
   With the ticks there is a button back to all games. The setting in the form "Settings" stays and shows the same mode.
4. Ticks made before the channel is connected are kept. The first post still follows the present rules: nothing is sent at the moment of connecting.

### One league

5. The form "League for a channel" creates the league and its channel settings together, or neither.
   The league is **not public** unless the owner makes it public. Its only tournament is the NHL, and the admin is its owner and first member.
6. The league page of the site has two tabs for the owner, "League" and "Telegram". Everything about the channel is in the second one: connection, times, games, posts,
   players, the look of the mini app and the advertising banner. (Changed on the owner's request on 2026-12-24; before, it was a page of its own, `/channels/<id>`, which now leads there.)
   For members the page says that the league is played in the channel, with a link if the channel is public.
7. The name is one, and it is changed in the tab "League".
8. The tournaments of such a league cannot be changed, and the server refuses it. Everything else in "Manage the league" works, the public flag too.
9. Deleting the league, in the tab "League", deletes both. The question says that the posts stop and the table disappears. Predictions stay.
10. A channel league counts toward both limits: 3 channel leagues and 30 leagues for one player.

### One table

11. The table holds the Telegram players and those site members who predicted at least one posted game. The number "playing" counts the same people.
    So a member who never predicts, the admin included, does not stand in the channel's table with zero points.
12. Points: the posted games of the league, regulation score, 3 / 2 / 1. Ties as now. Week and season everywhere, "all time" only on the site.
    A prediction made before joining counts, as in every league of the site.
13. The league page has the posted games that have not started, as the usual cards, so a member predicts right there.
    In the NHL section a member can also predict games that do not count here. The note under the table says which games count.
14. The site shows the top 100 and the member's own place when it is lower, like the mini app.
15. The owner can ban every player, from Telegram or from the site, by the rules of `2026-12-24-league-bans-design.md`. "Hide" stays as it is, for Telegram players only:
    it is not a strike, and the player does not learn of it. The list on the settings page has both kinds of players: the hidden ones, the top 100 of the season,
    then the 100 newest.
16. A site member can also be removed on the league page, as in every league. In this list there are site members only, the 100 newest, and the total number.
17. In the list "Leagues", the sidebar and the invite page the number of people of such a league is the number "playing", not the number of site members.

### Public or not

18. Not public is the default: on the site one joins only with the invite link, and the league is in no list. In Telegram everybody with a link to the mini app can play,
    in both cases, because the channel's posts carry it. The public flag means what it means for every league (`2026-12-24-public-leagues-design.md`): signed-in players see the league in the list and join
    without a link. The table and the names stay for members only on the site. The channel's posts show the top 10 to its readers in any case.

### Names

19. A site member appears in the channel's posts and in the mini app under the public name of the site: the tag, otherwise the username.
    In posts and in the mini app it has **no "@"**: Telegram turns "@ivan" into a link to a stranger's account.
20. The invite page and the button to join say it before joining: "Your name and points will be visible in the channel «…»".
21. The mini app says before the first save that the Telegram name appears in the league's table, in the channel and on the site.
22. The privacy policy names both.

## Approaches

**How the two leagues relate**

1. *One shared league* — **picked by the owner**. One table and one name; the channel is a setting of the league.
2. *Two linked leagues.* Less work, but two tables with different points, and the link is little more than a link.

**How it is stored** (builder's call)

1. *The channel league has the id of its private league and refers to it* — **chosen**. One key for bans, table and pages, and no additional column. Channel, times, posted games, posts and Telegram players stay
   in their tables and working code. The table is one SQL query over both kinds of players.
2. *Telegram players become ordinary members.* One list of players, but thousands of rows would pass through code made for 100 members,
   and the name and "hidden" of a Telegram player have no place there.
3. *Move everything into `private_leagues`.* The cleanest table on paper, and a rewrite of the bot that was released today.

## Data

- `channel_leagues.id` refers to `private_leagues.id`, and is deleted together with it.
- The migration makes a private league (NHL, owner as member, new invite code) for every channel league that exists.
- `channel_leagues.name` and `owner_id` stay as copies. The owner of a league never changes, and both ways to rename write both names in one transaction.
- After a rollback posting and playing go on. Creating a channel league does not work then, because the old code makes no private league.
  That is accepted: the feature is not in use yet.
- An owner who is in 30 leagues already still gets the league of the migration.

## Behaviour of the parts

- **The table** has one query for the posts, the mini app and the site. It stays in SQL and holds 5000 Telegram players.
  The site's own code for the tables of private leagues is not used for a channel league: it loads all rows into memory and leaves Telegram players out.
- **The 30 seconds of memory** are emptied after hiding, and also after a member leaves or is removed.
- **A banned or deleted owner**: the posts stop, as now.
- **Pictures** are removed from the storage from both delete buttons.

## Release

1. **Choosing the games** (behavior 1–4). Independent, can go out at once.
2. **Bans and strikes**, their own design. Starts when public leagues are merged: both change the same files.
3. **The shared league** (5–22), with bans of Telegram players.

## Future extension: widgets on other websites

Not built now. The owner wants leagues to be embeddable not only in Telegram channels but also in other websites, as separate widgets.

This design prepares it in one way: name, owner, players and table belong to the league, and only what is Telegram's belongs to the channel.
A widget is then a second way to play the same league, next to the channel. No common code for "ways to play" is written before the second one exists.

To decide then: how a visitor of a foreign website is recognised (the mini app has Telegram's signature, a website has nothing like it), whether the widget
takes predictions or only shows the table and the games, which websites may embed it (all pages now refuse to be framed), its look and language, and who pays.

## Verification

- Database tests: both leagues are created or neither; the migration; the table with Telegram players and members together, the same in all three places;
  members without a prediction; a removed and a banned player of both kinds; deleting from both sides; tournaments refused; more than 100 members; 5000 players stay fast.
- Unit tests: a site name never makes a mention in a post.
- By eye: a new league from the form to the ticks without a channel; the league page as owner and as member; phone and desktop, both themes and languages.
- With the test bot: a results post with a site member in it.

## Left to the builder

Exact texts, file layout, query design, styling with the present components.
