# Mini App Look, Step 1 (Colors) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Compute every color of the mini app from a background, an accent and an optional button color, give six ready schemes, and offer schemes from the pixels of a picture.

**Architecture:** One pure module, `src/app/lib/look.ts`, usable in the browser and on the server. It returns a light or dark base (the existing `data-theme` blocks of `globals.css`) and the tokens laid over it, so only the colors that depend on the pick are computed.

**Tech Stack:** TypeScript, `bun test`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-24-miniapp-look-design.md`

## Global Constraints

- Colors are `#rrggbb`. Every text reads at 4.5:1, the edge of a field at 3:1.
- The background is used exactly as picked. An unreadable accent is shifted lighter or darker, same hue, and reported as adjusted.
- Text on a button is white or black, whichever reads better. Without a button color the button is the accent.
- Green and red of results are not configurable.
- With a scheme no text stands directly on the background.
- Do not touch the files of the prizes work: `src/app/tg/TgTable.tsx`, `TABLE_LIMIT`.

## Review Focus

- Background near the light/dark border (lightness around `#767676`): text still reads.
- Accent equal to the background, or a button color of middle gray: text still reads.
- A gray banner with a few loud pixels: schemes stay black, white and gray.
- A photo with many shades of one color: it still counts as colorful.
- A fully transparent or empty picture: no schemes, no crash.

---

### Task 1: Colors of a look and the ready schemes

**Files:**
- Create: `src/app/lib/look.ts`, `src/app/lib/look.test.ts`
- Create: `src/app/lib/themeRules.ts` (the text/background pairs and the CSS block reader, moved out of the test)
- Modify: `src/app/lib/theme.test.ts`

**Interfaces — Produces:**
- `interface Scheme { background: string; accent: string }`, `interface Look extends Scheme { button?: string | null }`
- `lookColors(look: Look): { mode: "light" | "dark"; accentAdjusted: boolean; tokens: Record<string, string> }`
- `SCHEMES`: six `Scheme & { id: "ice" | "night" | "red" | "forest" | "gold" | "graphite" }`
- `contrast(a: string, b: string): number`

The token `--backdrop` is the picked background. `--paper` stays a near-white or near-black surface, so the existing rules hold for it unchanged. `--on-fill` is shared by all fills, so every fill is set.

- [ ] Move `block`, `light`, `dark`, `TEXT` to `themeRules.ts`; export `weakText(tokens)` there; `theme.test.ts` uses it. Run `bun test src/app/lib/theme.test.ts`: PASS.
- [ ] Write `look.test.ts`: all six schemes and a grid (every background of levels `00 55 aa ff` per channel plus grays around the border, the same list as accents, button none or one of them) give `weakText` = `[]` and `--field-line` on `--card` >= 3; every token except `--backdrop` exists in `globals.css`; `--backdrop` equals the background; a readable accent is not adjusted, white on white is; a set button color is `--red-fill`.
- [ ] Run: FAIL (module missing). Implement. Run: PASS.
- [ ] Commit `feat(look): colors of a channel's own look and ready schemes`.

### Task 2: Schemes from a picture

**Files:**
- Modify: `src/app/lib/look.ts`, `src/app/lib/look.test.ts`

**Interfaces — Produces:**
- `pictureSchemes(pixels: Uint8ClampedArray): Scheme[]` — RGBA as in `getImageData().data`; 0 or 3 schemes: dark, light, strongest color as the background.

- [ ] Tests: transparent and empty give `[]`; a gray picture (with 1% red) gives three schemes with equal channels; a one-color picture gives a dark, a light and that color; blue with orange gives blue background and orange accent; shades of one color count as colorful; every offered scheme passes `weakText`.
- [ ] Run: FAIL. Implement (buckets of 8 levels per channel; gray when colorful pixels are under 2%). Run: PASS.
- [ ] `bun test`, `bunx tsc --noEmit`, `bun run lint`; commit `feat(look): schemes from the pixels of a picture`.

## Step 2 (the shared channel league is in `main`)

A `ChannelLeague` has the same `id` as its `PrivateLeague`, so the look lives on `private_leagues` and the mini app reads it by that id.

### Task 3: Storage, picture kind, route

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261224220000_league_look/`, `src/app/lib/leaguePictures.ts`, `privateLeagueRepository.ts` (+ db test),
`src/app/api/league/[id]/upload.ts` (shared with the picture route), `src/app/api/league/[id]/look/route.ts` (+ test).

- Columns `look_background`, `look_accent`, `look_button` (`VARCHAR(7)`), `background_key` (`VARCHAR(64)`), all empty by default.
- Picture kind `background`: 1080 x 1920, same checks, limit and cleaning up (also when the league is deleted).
- `setLook(id, ownerId, look | null, { background?: string | null; banner?: string }): { replaced: string[] } | null`; `face(id)` gives `{ avatar, banner, look }`.
- `POST` takes the whole draft as `multipart/form-data` (colors, optional `picture`, optional `banner`, `removePicture`); `DELETE` is "Back to the usual look".
- Tests: only the owner; a color that is not `#rrggbb` is refused; a failed upload leaves no file and changes nothing; replaced pictures are removed.

### Task 4: The mini app

**Files:** `api/tg/league/[code]/route.ts` (+ db test), `src/app/tg/{TgApp,TgGames,TgHeader,useLook,useTelegram}`, `globals.css`, `layout.tsx`.

- The first answer carries `face`; a failed read gives `face: null`, never an error.
- `data-look="light|dark"` marks a scheme on the element that holds the tokens: `<html>` in the mini app, a box in the preview.
  The light and dark blocks of `globals.css` also match it, and Telegram's theme does not override it.
- Telegram's own bar takes the background: `setHeaderColor` (Bot API 6.9), `setBackgroundColor` (6.1).
- `.tg-plate` gives a surface to text that would stand on the background; the chosen tab and the main button get an edge.
  `TgTable.tsx` is not edited: its count line is styled from outside.

### Task 5: Settings with the preview

**Files:** `channels/[id]/{page.tsx,LookSettings.tsx,LookPreview.tsx}`, `messages/{ru,en}.json`.

- Six schemes, colors from the banner (up to three), background color or picture, accent, folded button color, adjusted-accent line.
- The preview is `TgHeader`, `Segmented` and `TgGames` with example games, `inert`.
- "Save" sends the draft; "Back to the usual look" asks first (`LeagueAction`).

### Check

- `bun test` with `TEST_DATABASE_URL`, `bunx tsc --noEmit`, `bun run lint`.
- By eye at 375 px: a light, a dark and a loud scheme, with and without a background picture; settings, preview and `/tg`.
