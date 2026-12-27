# Page "How it works" — design

**Date:** 2026-12-27
**Status:** Approach proposed in chat; the owner agreed and added the setup of leagues and of a Telegram channel.

## Intent

A new player does not understand what is going on, and the owner of a league or a channel does not know how to set it up. One public page explains both, and links lead to it from the places where the question comes up.

## What was missing

- The landing page spoke of football only: no NHL, no bets.
- Whoever comes by an invite link never sees the landing page, and the invite did not say how points are counted.
- The card with the rules on the dashboard goes away after the first settled pick. After that the rules were nowhere.
- Nothing said how points differ from coins.
- The steps of a channel are shown only after its league has been created.

## Behavior

1. `/how-it-works` is open without an account. A signed-in player sees it inside the site, with the usual menu; a visitor sees the bar of the legal pages.
2. Four sections, each with an anchor: `#play`, `#bets`, `#league`, `#telegram`. The last one is there only when the bot is switched on.
3. Detailed rules of the bets stay in the tab "Rules"; the page points to it.
4. Links: the landing page (menu, hero), the header (an icon, on a phone a line in the profile menu), the newcomer's card, the invite, the form of a new league (`#league`), the page of channel leagues (`#telegram`).
5. The invite also shows +3 / +2 / +1.
6. The landing page names NHL and the bets.

## Approaches

1. *One page with links from the places of the question* — **chosen**.
2. *Only an "About" page.* Cheaper, but those who come by an invite never find it.
3. *A tour over the screens.* People close it unread, and it breaks with every change of the design.

## Check

A test compares the button and page names quoted on the page with the real ones, in both languages: a renamed button must not leave wrong steps behind.

## Not included

Pictures of the screens (they get old), a link in the bot's answer to /start, a separate page for the website widget (its tab has its own steps).
