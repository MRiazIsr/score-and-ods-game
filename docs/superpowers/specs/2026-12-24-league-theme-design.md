# Pages look like their league — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24 from a sketch, with one addition: the league has to be recognised by its logo, not only by words.
**Changed by the owner on 2026-12-27:** all leagues share one design, the neutral one. Only our logo in the header changes, by the sport of the page (`data-sport`); a page with several sports or none keeps the red one.

**Intent.** The player sees at once which league a page belongs to.

**What changes.** Every league has its own colors, background and corner shape, in the light and the dark theme, and a band
with its logo at the top of the page: Premier League purple and magenta, Champions League navy and blue with soft corners, NHL ice and steel with sharp corners.

**Where.** Competition, match, NHL pages, private leagues; bets and the leaderboard follow the chosen competition.
The home page, the list of leagues and the sign-in pages stay neutral: they show several leagues or none.

**Our logo** is green with white on football pages, like ice on NHL pages (white with red lines), and the original red before the sign-in
(added by the owner on 2026-12-24).

**What stays.** Fonts, layout, the green and red of results.

**Logos** come from the sources we already use: football-data.org (`emblemUrl`) and the NHL (`assets.nhle.com`). They only identify the league, unchanged, on a light plate.

**How.** A page marks itself with `data-league="PL"`; CSS overrides the color variables for the whole document with `:root:has([data-league="PL"])`.
No JavaScript, so nothing flashes. An unknown league, or a browser without `:has`, keeps the neutral look.
Other ways: a class set on `<html>` by an effect flashes on load; a wrapper with the variables cannot reach the page background and the header.

**Checked by** the contrast test of the themes (4.5:1 for text), run for every league in both themes, and by eye.

**Not included.** Background drawings, league fonts, colors of teams.
