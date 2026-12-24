# Private leagues: several tournaments, a banner and an avatar — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.

## Intent

A league of friends should look like theirs, not like a tournament page, and friends should be able to compete in more than one tournament at once.

## Decided by the owner (2026-12-24)

- The owner of a league can give it a banner and an avatar. They are stored in Hetzner Object Storage (S3).
- The tournaments the league competes in are shown as labels.
- A league can compete in several tournaments, NHL included.

## Behavior

**Tournaments**

1. A new league ticks one or more of: Premier League, Champions League, NHL. At least one is needed.
2. The league owner can change the choice later. Points come from the usual predictions, so the table follows at once and nothing is lost.
3. The table has a tab for each tournament and, with two or more, a first tab "All tournaments": the sum of the points, exact scores, differences and outcomes.
   The periods week, season and all time work in every tab. "Season" is the current season of each tournament.
4. NHL has about 50 games a week, so it weighs more in the sum. The page says that the sum is a plain sum; the tabs show each tournament on its own.
5. Existing leagues keep their one tournament. (There is 1 in production.)

**Look**

6. The top of the page: the banner, over it the avatar, the name, the number of members, and the labels. A label is the logo of the tournament and its name on a white plate.
7. Without pictures: the initials of the league on a plain dark band. Nothing looks broken.
8. Colors: the tab of one tournament puts the page into its colors, as on the other pages. "All tournaments" is neutral. The banner stays the same.
9. The avatar and the labels are also shown in the list "Leagues with friends"; the avatar, banner and labels on the invite page, which is open to anyone with the link.

**Pictures**

10. Only the league owner uploads, replaces or removes them, in "Manage the league".
11. JPG, PNG or WebP, up to 5 MB. SVG, GIF and anything else is refused with a clear message.
12. The server decodes the picture and saves a new WebP: the avatar 256 × 256, the banner 1600 × 400, cropped around the center. The original is not kept, and with it go location and other hidden data.
13. Every upload gets a new random name. The old picture is deleted after the new one is saved, also when the league is deleted.
14. At most 20 uploads an hour for one player.
15. Without storage settings the upload is not offered, and everything else works, like the password letters without a mail key.

## Approaches

**Where a browser gets the pictures**

1. *Through our own address `/league-image/{key}`* — **recommended**. The bucket stays private, no foreign host appears in the pages, and Cloudflare caches the pictures,
   because a name never gets a second content. The cost is one small route.
2. *Straight from a public bucket.* No route, but the bucket has to be public, and its address and rules become part of the site.

**How the tournaments are stored**

1. *A table league + tournament code (`PL`, `CL`, `NHL`)* — **recommended**. NHL is not in `competitions`, so a code is the one key that fits all three.
2. *Add NHL to `competitions`.* Football code walks through that table, and NHL would leak into football pages.

**Talking to S3.** Three plain requests (put, get, delete) signed with `aws4fetch`, a small dependency without its own ones, instead of the full AWS SDK.
`sharp` is already installed with Next.js and works in production; it becomes a direct dependency.

## Data

- `private_league_tournaments`: league, code. Primary key: both. Filled from `competition_id` for the existing leagues.
- `private_leagues`: + `avatar_key`, `banner_key` (nullable). `competition_id` becomes nullable and is no longer read; it is dropped in a later release, so that a rollback stays possible.
- No picture data in the database. The bucket is not backed up: a lost picture means the plain look.

## Release

Two pull requests, each useful on its own:

1. **Tournaments and labels.** Needs nothing from the owner.
2. **Banner and avatar.** Needs the storage: a private bucket and a key pair at Hetzner (paid), and the `HETZNER_OBJECT_STORAGE_*` values in the server's `.env`.
   The owner enters the keys. The code can be merged before that: without the settings the upload is hidden.

## Not included

Cropping by hand, animated pictures, avatars of players, pictures in link previews, weights of tournaments in the sum, bets in private leagues,
a way to report a picture. An offensive picture is removed by hand in the database, like bans today.

## Checked by

- Unit tests: sum of the tables, choice of tournaments (none, unknown, repeated), recognition of the file type by content, not by name.
- Database tests: existing leagues keep their tournament; only the owner changes tournaments and pictures; the NHL table takes members only; players outside the league are not shown.
- Picture tests: a photo with a location comes out without it; a huge or broken file and an SVG named `.png` are refused.
- By eye: with and without pictures, one and three tournaments, phone and desktop, both themes and languages, the invite page signed out.
