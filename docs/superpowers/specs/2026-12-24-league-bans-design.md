# Bans in leagues and strikes — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.
**Builds on:** public leagues (branch `feat/public-leagues`). Comes before the shared channel league (`2026-12-24-channel-shared-league-design.md`), which uses it.

## Intent

Today a removed player can come back: to a public league at once, to a private one with the new link. The owner of a league needs a way to keep somebody out for good,
and a player whom many leagues throw out should lose the account.

## Decided by the owner (2026-12-24)

- The owner of a league can ban a player. A banned player cannot join that league again in any way.
- Every ban is a strike. 10 strikes ban the player on the whole site.

Everything else is a proposal of the builder.

## Behavior

1. In "Manage the league" every member has "Remove", as now, and "Ban". Removing is not a strike, and the player may come back.
2. The question before a ban says: the player cannot return and gets a strike, and 10 strikes block the account on the site.
3. A ban removes the player from the league and its table at once. Predictions stay.
4. A banned player is refused by the invite link, also a new one, and by the button of a public league, with the text "You are banned in this league".
   The league is not in their list of public leagues.
5. The owner of the league sees the banned players and can lift a ban. The strike goes away with it, and the player may join again.
6. Only a player who is in the league can be banned. The owner cannot ban themselves.
7. **One league owner gives a player at most one strike,** in however many leagues. So 10 strikes are 10 different people.
   Without this rule one person with 10 leagues could take away anybody's account.
8. The 10th strike bans the account on the site, with the ban that exists today: signed out everywhere, no sign-in, in no table.
   The site ban does not end by itself, also when a league ban is lifted later. The administrator of the site lifts it by hand, as today.
9. An administrator of the site collects strikes, but is never banned by them.
10. A strike stays when the league is deleted. Otherwise deleting old leagues would clean a player's record.
11. The terms of use say that leagues can ban, and that 10 strikes block the account. The privacy policy says that we store it.

**In a channel league** (built together with the shared league): the same "Ban" for Telegram players. The mini app refuses them in that league, other channels stay open.
A Telegram player and a site account are two accounts, so each has its own strikes, and a ban of one does not touch the other.

## Limits that stay

A ban is for an account. Somebody who registers again with another email, or opens another Telegram account, can join again. We store nothing that would recognise them.

## Approaches

1. *One table of bans; strikes are counted from it* — **recommended**. Nothing can go out of step, and lifting a ban needs no arithmetic.
2. *A counter on the player.* One number less to count, but it cannot say who gave a strike, so rule 7 is impossible.

## Data

- New table of bans: league (empty after the league is deleted), who banned, the player, the player's name at that moment (for the owner's list), date.
  Unique by league and player.
- Strikes of a player: the number of different people who banned them.
- The ban, the removal and the possible site ban are one transaction that locks the player, so two bans at once cannot miss the 10th strike,
  and a player cannot join while being banned.

## Not included

A reason for a ban, messages to the player about strikes, a page with one's own strikes, appeals (the terms name the support address), strikes that expire,
a list of site bans for the administrator.

## Verification

- Database tests: refused by link, by new link and by the public button; a ban at the same time as a join; two bans at the same time at 9 strikes; a second ban by the same owner
  in another league adds no strike; the 10th signs the player out; lifting; deleting the league keeps the strike; an administrator is not banned; only the owner bans.
- By eye: the question, the list of banned players, the refusal on the invite page; phone and desktop, both themes and languages.
