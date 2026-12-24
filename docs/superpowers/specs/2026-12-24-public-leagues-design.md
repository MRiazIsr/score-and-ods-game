# Public leagues — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.

## Intent

A league can be opened to everybody. Until now every league is private: only the invite link leads into it.

## Behavior

1. `private_leagues.is_public`, `false` by default. Existing leagues stay private, and a private league works as before.
2. Signed-in players see the public leagues they are not in on the page "Leagues": name, avatar, creator, number of members, tournaments, and a button to join without a link.
3. The table and the names of the members stay for members only, in a public league too.
4. The creator of the league sets the flag when creating it and later in "Manage the league". Members stay when a league becomes private again.
5. A removed player can join a public league again. The question before removing says so.
6. The privacy policy names what everybody sees of a public league.
7. A league whose creator is banned or deleted is not listed.

## Approaches

1. *A list, joining without a link, the table for members only* — **chosen**. Nothing about the present members is revealed when the flag changes.
2. *The table is open too.* Names and points of players who joined a private league would become visible to everybody.
3. *A flag changed by hand in the database.* Less code, but the creators decide nothing.

## Not included

A list of removed players who may not come back, search and pages in the list (it shows the 50 largest), public leagues for visitors without an account,
leagues of Telegram channels (a separate table).
