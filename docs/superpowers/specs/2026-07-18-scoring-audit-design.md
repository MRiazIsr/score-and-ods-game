# Scoring audit + regulation-time scoring — design

**Date:** 2026-07-18
**Status:** Approved (design), pending implementation plan

## Problem

The current scoring pipeline is opaque and, for knockout matches, incorrect:

1. **No audit trail.** `user_predictions.points_awarded` is a single mutable
   integer. There is no record of *why* a value was awarded — which rule fired,
   against which score, under which rule set, or when. Disputes and debugging
   are unresolvable after the fact.
2. **Extra time and penalties leak into scoring (correctness bug).**
   `syncMatches` scores against `score.fullTime`, but football-data.org defines
   `fullTime = regularTime + extraTime + penalties` (verified against stored
   `raw_data` for CL matches). We want to score against **90'+stoppage only**
   (`regularTime`). Example: the CL final (match 552096) is currently scored
   against **5:4** (includes the shootout) instead of **1:1**.
3. **Score corrections are frozen.** Awarding only fills predictions where
   `points_awarded IS NULL`. If the API later corrects a finished match's score,
   `syncMatches` overwrites the match row but never re-scores the predictions —
   match and points silently diverge. `clearPointsForMatch` exists but nothing
   calls it automatically.
4. **Leaderboard double-computes.** `CompetitionsService` recomputes the
   breakdown live (`pointsBreakdown`) while summing points from the cached
   column (`points_awarded ?? calculatePoints(...)`). After a rules change these
   two can disagree within a single row.
5. **Frontend cannot show ET / penalties.** The mapper hardcodes
   `duration: "REGULAR"` and only passes `fullTime`/`halfTime`, so the match card
   cannot distinguish 90', 120', and shootout results.

## Ground truth (verified against DB `raw_data`)

football-data.org `score` is cumulative:

| id | stage | duration | fullTime | regularTime | extraTime | penalties |
|----|-------|----------|----------|-------------|-----------|-----------|
| 552063 | PLAYOFFS | EXTRA_TIME | 3:2 | 3:0 | 0:2 | — |
| 552082 | LAST_16 | EXTRA_TIME | 5:0 | 3:0 | 2:0 | — |
| 552096 | FINAL | PENALTY_SHOOTOUT | 5:4 | 1:1 | 0:0 | 4:3 |

`fullTime = regularTime + extraTime + penalties`. Across both tracked
competitions (2001, 2021): `regularTime` is present in **100%** of non-REGULAR
matches and **0%** of REGULAR matches — so `regularTime ?? fullTime` is a safe
canonical "result we score against".

## Scope (this change)

- Audit columns on `user_predictions` — persist *why* each award happened.
- Score against `regularTime` (90'+stoppage), never ET or penalties (fix #2).
- Auto re-score on score correction (fix #3) via content-based idempotency.
- Recompute the 3 existing CL knockout matches on the next fetcher run.
- Match card: main score = 90'; ET and penalties shown as a secondary line for
  finished matches only.

Fix #4 (leaderboard double-compute) is resolved for free by routing all
consumers through the same scoring result and the `*_reg` columns.

## Approach

Chosen: **unified `reconcile` + single scoring-result object** (over a
minimal-columns variant). It handles audit, #2, and #3 through one coherent code
path and eliminates the dual-computation smell (#4). Cost: refactoring the two
`calculatePoints` call sites, absorbed behind thin compatibility wrappers.

## Data model

### `matches` — new columns (all nullable)

| Column | Meaning | Source (API `score`) |
|--------|---------|----------------------|
| `home_score_reg` / `away_score_reg` | 90'+stoppage | `regularTime ?? fullTime` |
| `home_score_pen` / `away_score_pen` | Penalty shootout | `penalties` |
| `duration` | REGULAR / EXTRA_TIME / PENALTY_SHOOTOUT | `score.duration` |

`home_score_ft` / `away_score_ft` stay as-is = API `fullTime` (reg+ET+pens),
used to derive the "after extra time" line on the card (`ft − pen`).
`home_score_ht` / `away_score_ht` (half-time) unchanged. `raw_data` remains the
raw archive.

### `user_predictions` — new audit columns

| Column | Meaning |
|--------|---------|
| `points_rule` | enum `exact` / `goalDiff` / `outcome` / `miss` |
| `scored_actual_home` / `scored_actual_away` | score awarded against (= `reg` at award time) |
| `rules_version` | int, version of `SCORING_RULES` |
| `scored_at` | timestamp of the award |

`scored_actual_*` + `rules_version` are the drift detector for auto re-scoring.

## Scoring core (`ScoringService`)

Replace the separate `calculatePoints` (→ number) and `pointsBreakdown`
(→ string) with one pure function:

```ts
export const RULES_VERSION = 1;   // bump manually when SCORING_RULES change

export interface ScoringResult { points: number; rule: PointBreakdown; }

export function scorePrediction(predicted: ScoreTuple, actual: ScoreTuple): ScoringResult
```

One evaluation → `{ points, rule }` always consistent (fixes #4). Keep thin
`calculatePoints` / `pointsBreakdown` wrappers over `scorePrediction` so existing
read sites (`CompetitionsService`, `DashboardService`) need not change at once.

`RULES_VERSION` is a **manually maintained int** — bumped on any change to
`SCORING_RULES`; forgetting is caught at code review.

`SCORING_RULES` unchanged: exact 3, goalDiff 2, outcome 1, miss 0.

## Award → reconcile

Rename `awardPointsForFinishedMatch` → `reconcilePointsForFinishedMatch`.
Idempotency becomes **content-based** instead of `NULL`-based:

```
reconcile(matchId, regHome, regAway, rulesVersion):
  for each prediction of match:
    needsScore =
         points_awarded IS NULL
      OR scored_actual_home != regHome  OR scored_actual_away != regAway
      OR rules_version != rulesVersion
    if needsScore:
      { points, rule } = scorePrediction(predicted, { home: regHome, away: regAway })
      update points_awarded, points_rule=rule,
             scored_actual_home/away, rules_version, scored_at
    else: skip
  return { scored, rescored }   // for logging
```

A later API score correction changes `reg` → drift detected → next run
re-scores and rewrites the audit. `clearPointsForMatch` stays as a manual
emergency reset.

## Data flow (fetcher → mapper → type)

- **`syncMatches` upsert:** write `*_reg = regularTime ?? fullTime`,
  `*_pen = penalties ?? null`, `duration = score.duration`. Pass `reg` (not
  `fullTime`) into `reconcile` — this is fix #2.
- **`mappers.ts` `toApiMatch`:** stop hardcoding `duration:"REGULAR"`; pass
  through real `duration`, `regularTime`, `fullTime`, `penalties`.
- **Frontend `Score` type:** add `regularTime: ScoreDetail`,
  `penalties: ScoreDetail | null` (`duration` already present).
- **`predictionRepository.findScoreboardRows`:** take `actual` from `*_reg`
  instead of `*_ft`, so the scoreboard breakdown matches what was scored.

## Match card (`MatchCardCompact`)

Main score switches from `fullTime` to `regularTime`. ET / penalties render as a
secondary line **only for finished matches**, only when present
(`duration !== "REGULAR"`).

REGULAR (unchanged):
```
   Arsenal  2 : 1  Chelsea
```

EXTRA_TIME (552063, reg 3:0, ft 3:2):
```
   TeamA  3 : 0  TeamB
        после доп. времени 3 : 2
```

PENALTY_SHOOTOUT (552096, reg 1:1, pen 4:3):
```
   TeamA  1 : 1  TeamB
        по пенальти 4 : 3
```

Secondary-line logic:
- `afterET = { ft.home − (pen?.home ?? 0), ft.away − (pen?.away ?? 0) }`
- show "после доп. времени `afterET`" if `afterET != reg`
- show "по пенальти `pen`" if `pen` present
- strings go to i18n `messages/ru.json` + `en.json`

The per-prediction points badge on the card is computed against `reg` —
consistent with the backend.

## One-time recompute of the 3 CL matches

No manual step required. Existing already-scored predictions have `NULL` audit
columns after migration (no backfill), so `scored_actual_home` is `NULL`; the
reconcile comparison `scored_actual_home !== regHome` (evaluated in application
code) is `NULL !== reg` → true → re-score. After the migration + logic deploy,
the next fetcher run upserts `*_reg`/`*_pen`/`duration` and `reconcile`
re-scores those rows against `reg`, populating the audit columns — this doubles
as the verification that fix #2 works. Optional safety hatch: a one-off
`clearPointsForMatch` over the three ids to force it.

## Testing

- `scorePrediction` — case table: exact / goalDiff / outcome / miss, including
  draw-as-goalDiff.
- `reconcile` — drift detector: NULL → scores; `reg` changed → re-scores;
  `rules_version` changed → re-scores; all match → skip (0 updates).
- `toApiMatch` — passes through `duration`/`regularTime`/`penalties` for
  non-REGULAR matches.
- Match card — secondary line: REGULAR hidden; EXTRA_TIME shows `afterET`;
  PENALTY shows penalties and hides the ET line when `afterET == reg`.

## Verification (live)

Run the fetcher locally, then screenshot the three CL cards in the browser —
expect the final to read `1:1` with "по пенальти 4:3" instead of `5:4`.

## Out of scope (noted, not addressed here)

- `AWARDED` (walkover) status not in the `MatchStatus` enum → such matches never
  reach FINISHED and are never scored.
- Points-award performance (per-match loop, per-row UPDATEs, full re-scan each
  run) — acceptable at current scale.
- Cancellation/annulment after scoring does not reverse already-awarded points.
