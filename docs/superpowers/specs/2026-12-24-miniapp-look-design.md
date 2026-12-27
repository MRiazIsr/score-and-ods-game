# The mini app looks like its channel — design

**Date:** 2026-12-24
**Status:** Approved by the owner on 2026-12-24.
**Builds on:** `2026-12-24-telegram-channel-bot-design.md` and the shared league (`2026-12-24-channel-shared-league-design.md`, branch
`feat/channel-shared-league`, not merged yet).

## Intent

The customer is the admin of a channel. The mini app should look like a part of that channel, not like somebody else's site, so that the admin wants to keep it and,
later, to pay for it. The same look will serve the widgets for other websites.

## Decided by the owner (2026-12-24)

- The admin can change the background, and build a color scheme or take a ready one.
- Uploading a banner gives a color scheme.
- The admin picks two colors, the background and the accent, and the rest is computed. The color of the buttons can be changed too.
- The settings must not be overloaded.

Everything else is a proposal of the builder, to be approved together with this document.

## Goals

- An admin gets a look of their own in under a minute: one click on a ready scheme, or one banner.
- Every text stays readable (4.5:1), whatever colors are picked.
- The admin sees before saving exactly what the players will see.

## Non-goals

- The look of the league page on the site. It keeps the colors of the tournaments.
- Fonts, corner shapes, order of the blocks, own texts, own CSS.
- The widget itself.

## Anti-goals

- A form with a field for every color.
- A look that imitates Telegram or its messages. Telegram's terms for developers forbid it (5.2, 5.3).

## Behavior

### Settings

```
Вид миниаппа
[Лёд] [Ночь] [Красный] [Лес] [Золото] [Графит]     готовые схемы
[Цвета из баннера]                                 3 варианта на выбор
Фон      ■ #0B1D33      [Картинка]
Акцент   ■ #E4002B
▸ Цвет кнопок            по умолчанию как акцент
┌ Так увидят игроки ──────────┐
│ ▓▓▓ баннер ▓▓▓  Хоккей ночью │
│ [Прогнозы] [Таблица]         │
│ Бостон – Айлендерс   [3:2]   │
│ [ Сохранить ]                │
└──────────────────────────────┘
[Сохранить]  [Вернуть обычный вид]
```

1. The block stands on the settings page of the channel, for the owner of the league.
2. A ready scheme fills the background and the accent. The admin can change them afterwards. There are six.
   Until a look is saved, the first one is picked (owner, 2026-12-27).
3. "Colors from the banner" reads the banner the league has, or asks for one. It offers up to three schemes: a dark one, a light one and one with the strongest color as the background.
   A gray banner gives schemes in black, white and gray. Nothing changes until the admin picks one and saves.
   A new banner chosen here becomes the banner of the league on "Save", on the site too, and the form says so.
4. The background is a color or a picture. With a picture the background color stays set: it shows while the picture loads, and the other colors are computed from it.
5. The color of the buttons is folded away. Until it is set, it is the accent.
6. The preview changes at once with every choice. It is made of the real components of the mini app with example games.
   Colors and pictures chosen here go to the players together, on "Save": until then a new picture stays in the admin's browser.
7. "Back to the usual look" removes the colors and the background picture. The banner and the avatar stay, because the league uses them on the site.

### Mini app

8. The header shows the banner with the avatar and the name of the channel on it. Without a banner: the avatar and the name. Without both: as now.
9. With a scheme the app looks the same for everybody, whatever theme Telegram has: the admin's look wins, and the admin has seen exactly this one.
   Without a scheme everything stays as now and follows Telegram's theme.
10. Telegram's own bar above the app gets the color of the background, where the version of Telegram can do it.
11. The accent colors points, the player's own row and the edges of the score fields. The button color is for the buttons and the chosen tab.
    Green and red of results keep their meaning and are not configurable.
12. With a scheme no text stands directly on the background, color or picture: games, tables, headings, notes and the bar with "Save" have a solid surface.
13. When the picture does not load, the background color stays. When the look cannot be read, the app shows the usual one. A look never stops a prediction.

### Advertising banner (added on the owner's request, 2026-12-24)

The owner of a channel can put one banner under the header, above all tabs: a picture, shown whole, and a link. It is there when it has both, and each is saved on its own.
It is marked "Реклама" with the name of the site it leads to. Only `https://` links; `t.me` opens inside Telegram, everything else in the browser.
The owner of the channel answers for the advertising, and the terms say so. Not included: several banners, dates, counting clicks.

### Computing the colors

14. The background is used exactly as picked. From its lightness follows whether the surfaces are almost white with dark text or almost black with light text,
    each with a slight tint of the background. So a loud or middle-gray background is possible, and results keep their green and red.
15. A picked accent that would be unreadable is shifted lighter or darker, with the same hue, until it reads. The preview shows the shifted color, and a line says that it was adjusted.
    The picked value itself is kept.
16. The text on a button is white or black, whichever reads better.

## Approaches

**Colors**

1. *Two colors and an optional button color, the rest computed* — **picked by the owner**. Ready schemes and the banner only fill the same fields, so there is one mechanism.
2. *A field for every color.* Full freedom, about ten fields, and unreadable screens.
3. *Ready schemes only.* Nothing to break, but not the admin's own look.

**Light and dark**

1. *One look for everybody* — **recommended**. The brand is recognisable, and the preview is the truth.
2. *Two versions of each scheme, by Telegram's theme.* The admin would have to check two looks, and a background picture fits only one of them.

## Data

- The look belongs to the league (`private_leagues`), not to the channel, so a widget can use it: background color, accent, button color, name of the background picture. All empty by default.
- Colors are accepted only as `#rrggbb`, and checked by the server.
- The background picture goes the way of the other league pictures: same storage, checks, limits and cleaning up, a third kind next to avatar and banner. Upright, cut to 1080 × 1920.
- The schemes from the banner are computed in the admin's browser from a small copy of the picture. Nothing is uploaded or stored for that.
- If a picture fails to upload on "Save", the form says so and nothing of the look changes.
- The look comes with the first answer of the mini app's API.

## Order of work

1. Computing the colors, the ready schemes, colors from a picture. Pure functions with tests, independent of other work: can start at once.
2. Storage, settings, preview, mini app. Starts when the shared league is merged, because the look belongs to its table and its settings page.

## Verification

- Unit tests: every ready scheme, and a grid of backgrounds, accents and button colors, pass the contrast rules of `theme.test.ts`; a gray, a one-color and a colorful picture give usable schemes.
- Database and route tests: only the owner changes the look; a wrong color is refused; the old background picture is removed from the storage.
- By eye: a light, a dark and a loud scheme, with and without a background picture, on a phone; the preview next to the real mini app.
- With the test bot: Telegram's bar on iOS, Android and Desktop.

## Left to the builder

The exact schemes, the formulas, how the colors reach the page, texts, layout within the present components.
