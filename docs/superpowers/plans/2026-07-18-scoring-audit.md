# Scoring Audit + Regulation-Time Scoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Score football predictions against 90'+stoppage (regulation) time only, persist an audit trail explaining every award, auto re-score on API score corrections, and show extra-time/penalties as a secondary line on the match card.

**Architecture:** A single pure `scorePrediction` returns `{points, rule}`; award becomes a content-based `reconcile` that re-scores whenever the stored regulation score or rules version drifts. New `matches` columns carry the regulation/penalty scores + duration through the fetcher → mapper → frontend, so the card can render 90' / 120' / shootout distinctly.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Prisma 5 + PostgreSQL, axios, tsx (fetcher), next-intl (i18n).

## Global Constraints

- **No test runner** — verification is live: `npm run fetcher:dev`, `docker exec tip-manager-postgres psql -U postgres -d tip_manager -c "..."`, `npx tsc --noEmit` for compile, and a browser screenshot for the card. Do **not** add vitest/jest.
- **DB access:** local Postgres in container `tip-manager-postgres`, port 5435; `DATABASE_URL` already in `.env`.
- **`points_rule` is a plain `String?`** column holding the existing `PointBreakdown` literals: `"exact" | "goalDiff" | "outcome" | "miss"` — no Prisma enum, to avoid a mapping layer.
- **Prisma column naming:** snake_case DB columns via `@map`, camelCase in the model (follow existing `homeScoreFt` → `@map("home_score_ft")` style).
- **`RULES_VERSION` is a manually maintained int** — bump on any `SCORING_RULES` change.
- **Scoring canon is `regularTime ?? fullTime`** — never score against ET or penalties.
- **Commit after each task.** End commit messages with the repo's required trailers (see any recent commit).
- **Design spec:** `docs/superpowers/specs/2026-07-18-scoring-audit-design.md`.

---

## File Structure

- `prisma/schema.prisma` — add columns to `Match` and `UserPrediction` (Task 1).
- `prisma/migrations/<ts>_scoring_audit/` — generated migration (Task 1).
- `src/app/server/services/ScoringService.ts` — `scorePrediction`, `RULES_VERSION`, wrappers (Task 2).
- `src/app/server/db/repositories/predictionRepository.ts` — `reconcilePointsForFinishedMatch`, audit writes, scoreboard uses reg (Task 3).
- `src/app/server/db/repositories/matchRepository.ts` — `MatchUpsertInput` + `upsertBatch` write reg/pen/duration (Task 4).
- `scripts/fetcher/types.ts` + `scripts/fetcher/syncMatches.ts` — API score fields, populate columns, reconcile against reg, structured log (Task 5).
- `src/app/server/services/mappers.ts` + `src/app/server/modules/competitions/types.ts` — pass through duration/regularTime/penalties (Task 6).
- `src/app/client/components/stadium/MatchCardCompact.tsx` + `messages/ru.json` + `messages/en.json` — main = 90', secondary ET/penalty line (Task 7).
- Live verification + 3-match recompute (Task 8).

---

## Task 1: Database schema + migration

**Files:**
- Modify: `prisma/schema.prisma:124-172` (`Match` and `UserPrediction` models)
- Create: `prisma/migrations/<timestamp>_scoring_audit/migration.sql` (generated)

**Interfaces:**
- Produces (Prisma model fields, all nullable):
  - `Match.homeScoreReg`, `Match.awayScoreReg`, `Match.homeScorePen`, `Match.awayScorePen` (`Int?`), `Match.duration` (`String?`)
  - `UserPrediction.pointsRule` (`String?`), `scoredActualHome` (`Int?`), `scoredActualAway` (`Int?`), `rulesVersion` (`Int?`), `scoredAt` (`DateTime?`)

- [ ] **Step 1: Add columns to the `Match` model**

In `prisma/schema.prisma`, inside `model Match { ... }`, after the line `awayScoreHt   Int?        @map("away_score_ht")` (line 137), add:

```prisma
  homeScoreReg  Int?        @map("home_score_reg")
  awayScoreReg  Int?        @map("away_score_reg")
  homeScorePen  Int?        @map("home_score_pen")
  awayScorePen  Int?        @map("away_score_pen")
  duration      String?     @db.VarChar(32)
```

- [ ] **Step 2: Add audit columns to the `UserPrediction` model**

In `model UserPrediction { ... }`, after `pointsAwarded Int?     @map("points_awarded")` (line 161), add:

```prisma
  pointsRule       String?   @map("points_rule") @db.VarChar(16)
  scoredActualHome Int?      @map("scored_actual_home")
  scoredActualAway Int?      @map("scored_actual_away")
  rulesVersion     Int?      @map("rules_version")
  scoredAt         DateTime? @map("scored_at")
```

- [ ] **Step 3: Create and apply the migration**

Run: `npm run prisma:migrate:dev -- --name scoring_audit`
Expected: Prisma creates `prisma/migrations/<ts>_scoring_audit/migration.sql` with `ALTER TABLE "matches" ADD COLUMN ...` and `ALTER TABLE "user_predictions" ADD COLUMN ...`, applies it, and regenerates the client. Output ends with `Your database is now in sync with your schema.`

- [ ] **Step 4: Verify columns exist**

Run:
```bash
docker exec tip-manager-postgres psql -U postgres -d tip_manager -c "\d matches" -c "\d user_predictions"
```
Expected: `matches` lists `home_score_reg, away_score_reg, home_score_pen, away_score_pen, duration`; `user_predictions` lists `points_rule, scored_actual_home, scored_actual_away, rules_version, scored_at`.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(db): add regulation/penalty score + prediction audit columns"
```

---

## Task 2: ScoringService — `scorePrediction` + `RULES_VERSION`

**Files:**
- Modify: `src/app/server/services/ScoringService.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `export const RULES_VERSION = 1`
  - `export interface ScoringResult { points: number; rule: PointBreakdown }`
  - `export function scorePrediction(predicted: ScoreTuple, actual: ScoreTuple): ScoringResult`
  - `calculatePoints` and `pointsBreakdown` kept with identical signatures (now thin wrappers).

- [ ] **Step 1: Replace the body of `ScoringService.ts`**

Overwrite `src/app/server/services/ScoringService.ts` with:

```ts
export interface ScoreTuple {
    home: number;
    away: number;
}

export const SCORING_RULES = {
    exact: 3,
    goalDiff: 2,
    outcome: 1,
    miss: 0,
} as const;

/**
 * Version of SCORING_RULES + calculation semantics. Bump manually whenever the
 * rules or scorePrediction logic change so awards can be re-reconciled.
 */
export const RULES_VERSION = 1;

export type PointBreakdown = "exact" | "goalDiff" | "outcome" | "miss";

export interface ScoringResult {
    points: number;
    rule: PointBreakdown;
}

/**
 * Pure function — given a predicted and actual score, return the points AND the
 * rule that produced them, always consistent (single source of truth).
 *
 * Rules (checked most-valuable first):
 *   - Exact score:        3 points (exact)
 *   - Correct goal diff:  2 points (goalDiff)
 *   - Correct winner:     1 point  (outcome)
 *   - Miss:               0 points (miss)
 */
export function scorePrediction(predicted: ScoreTuple, actual: ScoreTuple): ScoringResult {
    if (predicted.home === actual.home && predicted.away === actual.away) {
        return { points: SCORING_RULES.exact, rule: "exact" };
    }
    if (predicted.home - predicted.away === actual.home - actual.away) {
        return { points: SCORING_RULES.goalDiff, rule: "goalDiff" };
    }
    const pOutcome = Math.sign(predicted.home - predicted.away);
    const aOutcome = Math.sign(actual.home - actual.away);
    if (pOutcome === aOutcome) {
        return { points: SCORING_RULES.outcome, rule: "outcome" };
    }
    return { points: SCORING_RULES.miss, rule: "miss" };
}

/** Back-compat wrapper — points only. */
export function calculatePoints(predicted: ScoreTuple, actual: ScoreTuple): number {
    return scorePrediction(predicted, actual).points;
}

/** Back-compat wrapper — rule only. */
export function pointsBreakdown(
    predicted: ScoreTuple,
    actual: ScoreTuple,
): PointBreakdown {
    return scorePrediction(predicted, actual).rule;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors from `ScoringService.ts` or its importers (`predictionRepository`, `CompetitionsService`, `DashboardService`, `MatchCardCompact`). `calculatePoints`/`pointsBreakdown` keep their old signatures, so callers are unaffected.

- [ ] **Step 3: Commit**

```bash
git add src/app/server/services/ScoringService.ts
git commit -m "refactor(scoring): single scorePrediction returning points+rule, add RULES_VERSION"
```

---

## Task 3: predictionRepository — reconcile + audit + scoreboard-from-reg

**Files:**
- Modify: `src/app/server/db/repositories/predictionRepository.ts`

**Interfaces:**
- Consumes: `scorePrediction`, `RULES_VERSION` from `ScoringService` (Task 2).
- Produces:
  - `reconcilePointsForFinishedMatch(matchId: number, regHome: number, regAway: number, rulesVersion?: number): Promise<{ scored: number; rescored: number }>`
  - `findScoreboardRows` now derives `actual` from `home_score_reg ?? home_score_ft`.
  - `awardPointsForFinishedMatch` is **removed** (replaced by reconcile).

- [ ] **Step 1: Update the ScoringService import**

At the top of `predictionRepository.ts`, replace:

```ts
import { calculatePoints } from "@/app/server/services/ScoringService";
```

with:

```ts
import { scorePrediction, RULES_VERSION } from "@/app/server/services/ScoringService";
```

- [ ] **Step 2: Replace `awardPointsForFinishedMatch` with `reconcilePointsForFinishedMatch`**

Replace the whole `awardPointsForFinishedMatch` method (currently `predictionRepository.ts:168-193`) with:

```ts
    /**
     * Reconcile points for a FINISHED match against its regulation-time score.
     * Content-based idempotency: (re)scores a prediction when it is unscored,
     * when the regulation score it was scored against has drifted, or when the
     * rules version changed. Writes the audit columns on every (re)score.
     *
     * Returns counts of freshly-scored and re-scored predictions.
     */
    async reconcilePointsForFinishedMatch(
        matchId: number,
        regHome: number,
        regAway: number,
        rulesVersion: number = RULES_VERSION,
    ): Promise<{ scored: number; rescored: number }> {
        const preds = await prisma.userPrediction.findMany({
            where: { matchId },
            select: {
                id: true,
                homeScore: true,
                awayScore: true,
                pointsAwarded: true,
                scoredActualHome: true,
                scoredActualAway: true,
                rulesVersion: true,
            },
        });

        const now = new Date();
        let scored = 0;
        let rescored = 0;
        const updates = [];

        for (const p of preds) {
            const isFresh = p.pointsAwarded === null;
            const drift =
                p.scoredActualHome !== regHome ||
                p.scoredActualAway !== regAway ||
                p.rulesVersion !== rulesVersion;
            if (!isFresh && !drift) continue;

            const { points, rule } = scorePrediction(
                { home: p.homeScore, away: p.awayScore },
                { home: regHome, away: regAway },
            );
            if (isFresh) scored++;
            else rescored++;

            updates.push(
                prisma.userPrediction.update({
                    where: { id: p.id },
                    data: {
                        pointsAwarded: points,
                        pointsRule: rule,
                        scoredActualHome: regHome,
                        scoredActualAway: regAway,
                        rulesVersion,
                        scoredAt: now,
                    },
                }),
            );
        }

        if (updates.length > 0) await prisma.$transaction(updates);
        return { scored, rescored };
    },
```

- [ ] **Step 3: Point `findScoreboardRows` at the regulation score**

In `findScoreboardRows` (currently `predictionRepository.ts:126-160`), change the `include.match.select` from:

```ts
                select: { homeScoreFt: true, awayScoreFt: true },
```

to:

```ts
                select: {
                    homeScoreFt: true,
                    awayScoreFt: true,
                    homeScoreReg: true,
                    awayScoreReg: true,
                },
```

and change the `return rows.map(...)` `actual` line from:

```ts
            actual: { home: r.match.homeScoreFt!, away: r.match.awayScoreFt!  },
```

to:

```ts
            actual: {
                home: r.match.homeScoreReg ?? r.match.homeScoreFt!,
                away: r.match.awayScoreReg ?? r.match.awayScoreFt!,
            },
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: an error in `scripts/fetcher/syncMatches.ts` about `awardPointsForFinishedMatch` no longer existing — that is fixed in Task 5. No other errors. (If verifying this task alone, confirm the only error is that call site.)

- [ ] **Step 5: Commit**

```bash
git add src/app/server/db/repositories/predictionRepository.ts
git commit -m "feat(scoring): content-based reconcile with audit trail, scoreboard uses regulation score"
```

---

## Task 4: matchRepository — persist reg/pen/duration on upsert

**Files:**
- Modify: `src/app/server/db/repositories/matchRepository.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `MatchUpsertInput` gains optional `homeScoreReg`, `awayScoreReg`, `homeScorePen`, `awayScorePen` (`number | null`) and `duration` (`string | null`); `upsertBatch` writes them.

- [ ] **Step 1: Extend `MatchUpsertInput`**

In `matchRepository.ts`, inside `export type MatchUpsertInput = { ... }`, after `awayScoreHt?: number | null;` (line 42), add:

```ts
    homeScoreReg?: number | null;
    awayScoreReg?: number | null;
    homeScorePen?: number | null;
    awayScorePen?: number | null;
    duration?: string | null;
```

- [ ] **Step 2: Confirm `upsertBatch` needs no field-list change**

Open `upsertBatch` (the method spreading `...rest` into `create`/`update`). It destructures `const { rawData, ...rest } = m;` and spreads `rest`, so the new optional fields flow through automatically. No code change needed here — just confirm the spread pattern is present.

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: same single pre-existing error from Task 3 (the fetcher call site), nothing new from `matchRepository.ts`.

- [ ] **Step 4: Commit**

```bash
git add src/app/server/db/repositories/matchRepository.ts
git commit -m "feat(db): accept regulation/penalty score + duration in match upsert"
```

---

## Task 5: Fetcher — populate columns, score against regulation, structured log

**Files:**
- Modify: `scripts/fetcher/types.ts`
- Modify: `scripts/fetcher/syncMatches.ts`

**Interfaces:**
- Consumes: `MatchUpsertInput` reg/pen/duration fields (Task 4); `reconcilePointsForFinishedMatch` (Task 3).
- Produces: match rows with `home/away_score_reg`, `home/away_score_pen`, `duration` populated; predictions reconciled against regulation score.

- [ ] **Step 1: Add `regularTime` and `penalties` to the API score type**

In `scripts/fetcher/types.ts`, inside `export interface ApiMatchScore { ... }` (starts line 32), after `halfTime: { home: number | null; away: number | null };` (line 36), add:

```ts
    regularTime?: { home: number | null; away: number | null } | null;
    penalties?: { home: number | null; away: number | null } | null;
```

- [ ] **Step 2: Populate the new columns in the match upsert**

In `scripts/fetcher/syncMatches.ts`, in the `matchRepository.upsertBatch(validMatches.map((m) => ({ ... })))` block, after the line `awayScoreHt: m.score.halfTime.away ?? null,`, add:

```ts
            homeScoreReg: m.score.regularTime?.home ?? m.score.fullTime.home ?? null,
            awayScoreReg: m.score.regularTime?.away ?? m.score.fullTime.away ?? null,
            homeScorePen: m.score.penalties?.home ?? null,
            awayScorePen: m.score.penalties?.away ?? null,
            duration: m.score.duration ?? null,
```

- [ ] **Step 3: Reconcile against regulation time with a structured per-match log**

Replace the finished-match scoring block (from `const finished = data.matches.filter(` through the `if (totalAwarded > 0) { ... }` log) with:

```ts
    // (Re)score FINISHED matches against regulation time (90'+stoppage), never ET/penalties.
    const finished = data.matches.filter(
        (m) =>
            normalizeStatus(m.status) === "FINISHED" &&
            (m.score.regularTime?.home ?? m.score.fullTime.home) !== null &&
            (m.score.regularTime?.away ?? m.score.fullTime.away) !== null,
    );
    let totalScored = 0;
    let totalRescored = 0;
    for (const m of finished) {
        const regHome = (m.score.regularTime?.home ?? m.score.fullTime.home)!;
        const regAway = (m.score.regularTime?.away ?? m.score.fullTime.away)!;
        const { scored, rescored } = await predictionRepository.reconcilePointsForFinishedMatch(
            m.id,
            regHome,
            regAway,
        );
        totalScored += scored;
        totalRescored += rescored;
        if (scored > 0 || rescored > 0) {
            const ft = `${m.score.fullTime.home}:${m.score.fullTime.away}`;
            console.log(
                `[score ${m.id}] reg=${regHome}:${regAway} (${m.score.duration}, ft=${ft}) · scored ${scored}, rescored ${rescored}`,
            );
        }
    }
    if (totalScored > 0 || totalRescored > 0) {
        console.log(
            `[syncMatches ${competitionId}] scored ${totalScored}, rescored ${totalRescored} predictions`,
        );
    }
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors (the Task 3 call-site error is now resolved).

- [ ] **Step 5: Run the fetcher and verify columns populate**

Run: `npm run fetcher:dev`
Expected: completes `2 ok, 0 failed`. For CL you should see `[score 552096] reg=1:1 (PENALTY_SHOOTOUT, ft=5:4) · scored 0, rescored N` if any predictions exist for it (N ≥ 0).

Then verify columns:
```bash
docker exec tip-manager-postgres psql -U postgres -d tip_manager -c \
"select id, duration, home_score_reg, away_score_reg, home_score_pen, away_score_pen, home_score_ft, away_score_ft from matches where id in (552063,552082,552096);"
```
Expected:
```
 552063 | EXTRA_TIME       | 3 | 0 |   |   | 3 | 2
 552082 | EXTRA_TIME       | 3 | 0 |   |   | 5 | 0
 552096 | PENALTY_SHOOTOUT | 1 | 1 | 4 | 3 | 5 | 4
```

- [ ] **Step 6: Commit**

```bash
git add scripts/fetcher/types.ts scripts/fetcher/syncMatches.ts
git commit -m "feat(fetcher): score against regulation time, persist reg/pen/duration, structured log"
```

---

## Task 6: Mapper + frontend Score type — pass through duration/regularTime/penalties

**Files:**
- Modify: `src/app/server/modules/competitions/types.ts:47-52` (`Score` interface)
- Modify: `src/app/server/services/mappers.ts:55-60` (`toApiMatch` score block)

**Interfaces:**
- Consumes: `Match` DB columns from Task 1.
- Produces: frontend `Score` gains `regularTime: ScoreDetail` and `penalties: ScoreDetail | null`; `duration`/`winner` now carry real values.

- [ ] **Step 1: Extend the `Score` interface**

In `src/app/server/modules/competitions/types.ts`, change the `Score` interface (lines 47-52) to:

```ts
interface Score {
    winner: string | null;
    duration: string;
    fullTime: ScoreDetail;
    halfTime: ScoreDetail;
    regularTime: ScoreDetail;
    penalties: ScoreDetail | null;
}
```

- [ ] **Step 2: Pass real values through the mapper**

In `src/app/server/services/mappers.ts`, replace the `score: { ... }` object (lines 55-60) with:

```ts
        score: {
            winner: null,
            duration: m.duration ?? "REGULAR",
            fullTime: { home: m.homeScoreFt ?? null, away: m.awayScoreFt ?? null },
            halfTime: { home: m.homeScoreHt ?? null, away: m.awayScoreHt ?? null },
            regularTime: { home: m.homeScoreReg ?? null, away: m.awayScoreReg ?? null },
            penalties:
                m.homeScorePen === null && m.awayScorePen === null
                    ? null
                    : { home: m.homeScorePen ?? null, away: m.awayScorePen ?? null },
        },
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors. `DbMatch` (Prisma `Match`) now carries the new fields, so `m.homeScoreReg` etc. are typed.

- [ ] **Step 4: Commit**

```bash
git add src/app/server/modules/competitions/types.ts src/app/server/services/mappers.ts
git commit -m "feat(competitions): map regulation/penalty score + real duration to frontend"
```

---

## Task 7: Match card — main = 90', secondary ET/penalty line

**Files:**
- Modify: `src/app/client/components/stadium/MatchCardCompact.tsx`
- Modify: `messages/ru.json` (inside `"match"` block, ~line 296)
- Modify: `messages/en.json` (inside `"match"` block, ~line 296)

**Interfaces:**
- Consumes: `match.score.regularTime`, `match.score.penalties`, `match.score.duration`, `match.score.fullTime` (Task 6); `finished` flag already in component.
- Produces: card renders the regulation score as the main score and a secondary line for finished non-REGULAR matches.

- [ ] **Step 1: Add i18n strings (ru)**

In `messages/ru.json`, inside the `"match"` object, after `"lockedInBadge": "Зафиксировано {home}–{away}",` add:

```json
        "afterExtraTime": "после доп. времени {home}–{away}",
        "penaltyShootout": "по пенальти {home}–{away}",
```

- [ ] **Step 2: Add i18n strings (en)**

In `messages/en.json`, inside the `"match"` object, after `"lockedInBadge": "Locked in {home}–{away}",` add:

```json
        "afterExtraTime": "after extra time {home}–{away}",
        "penaltyShootout": "penalties {home}–{away}",
```

- [ ] **Step 3: Base the main score on regulation time**

In `MatchCardCompact.tsx`, replace the three lines (currently 163-165):

```ts
    const ftHome = match.score.fullTime.home;
    const ftAway = match.score.fullTime.away;
    const hasResult = ftHome !== null && ftAway !== null;
```

with:

```ts
    const regHome = match.score.regularTime.home ?? match.score.fullTime.home;
    const regAway = match.score.regularTime.away ?? match.score.fullTime.away;
    const hasResult = regHome !== null && regAway !== null;

    // Secondary line for finished non-REGULAR matches (extra time / penalties).
    const pen = match.score.penalties;
    const ftH = match.score.fullTime.home;
    const ftA = match.score.fullTime.away;
    const afterEtHome = ftH !== null ? ftH - (pen?.home ?? 0) : null;
    const afterEtAway = ftA !== null ? ftA - (pen?.away ?? 0) : null;
    const showAfterEt =
        finished &&
        match.score.duration !== "REGULAR" &&
        afterEtHome !== null &&
        afterEtAway !== null &&
        (afterEtHome !== regHome || afterEtAway !== regAway);
    const showPenalties =
        finished && pen !== null && pen.home !== null && pen.away !== null;
```

- [ ] **Step 4: Render the regulation score in `center`**

In the `center` IIFE, in the `if (hasResult)` branch (currently lines 200-213), replace `<span>{ftHome}</span>` with `<span>{regHome}</span>` and `<span>{ftAway}</span>` with `<span>{regAway}</span>`.

- [ ] **Step 5: Render the secondary line under the score**

Find where `center` is placed in the JSX: `<div className="flex items-center justify-center">{center}</div>` (line 506). Replace that single element with:

```tsx
                    <div className="flex flex-col items-center justify-center">
                        {center}
                        {showAfterEt && (
                            <span style={{ fontSize: 10, color: "#4A5148", marginTop: 2 }}>
                                {t("match.afterExtraTime", { home: afterEtHome!, away: afterEtAway! })}
                            </span>
                        )}
                        {showPenalties && (
                            <span style={{ fontSize: 10, color: "#4A5148", marginTop: 2 }}>
                                {t("match.penaltyShootout", { home: pen!.home!, away: pen!.away! })}
                            </span>
                        )}
                    </div>
```

- [ ] **Step 6: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 7: Live check in the browser**

Run the dev server (`npm run dev`), open the CL competition page, and screenshot the finished knockout cards. Expected: the final reads `1 – 1` with a secondary line `по пенальти 4–3` (ru) / `penalties 4–3` (en); match 552063 reads `3 – 0` with `после доп. времени 3–2`. REGULAR matches show no secondary line.

- [ ] **Step 8: Commit**

```bash
git add src/app/client/components/stadium/MatchCardCompact.tsx messages/ru.json messages/en.json
git commit -m "feat(card): show regulation score as main, extra-time/penalties as secondary line"
```

---

## Task 8: Live verification + recompute of the 3 CL knockout matches

**Files:** none (verification only).

**Interfaces:**
- Consumes: the full pipeline (Tasks 1-7).

- [ ] **Step 1: Confirm audit columns are written for a real award**

If no predictions exist on the three CL matches, insert throwaway ones directly (they exercise the reconcile path). Pick any existing user id:
```bash
docker exec tip-manager-postgres psql -U postgres -d tip_manager -c \
"insert into user_predictions (id, user_id, match_id, home_score, away_score, created_at, updated_at) select gen_random_uuid(), (select id from users limit 1), 552096, 1, 1, now(), now() on conflict do nothing;"
```

- [ ] **Step 2: Simulate a legacy award, then let reconcile correct it**

Force a stale award (as if scored under the old fullTime logic) and confirm reconcile re-scores against regulation time:
```bash
docker exec tip-manager-postgres psql -U postgres -d tip_manager -c \
"update user_predictions set points_awarded = 0, scored_actual_home = 5, scored_actual_away = 4, rules_version = 1 where match_id = 552096;"
```
Then run: `npm run fetcher:dev`
Expected log line: `[score 552096] reg=1:1 (PENALTY_SHOOTOUT, ft=5:4) · scored 0, rescored 1`.

- [ ] **Step 3: Verify the audit trail**

Run:
```bash
docker exec tip-manager-postgres psql -U postgres -d tip_manager -c \
"select match_id, home_score, away_score, points_awarded, points_rule, scored_actual_home, scored_actual_away, rules_version, scored_at is not null as scored from user_predictions where match_id = 552096;"
```
Expected: a prediction of `1:1` shows `points_awarded = 3`, `points_rule = exact`, `scored_actual_home = 1`, `scored_actual_away = 1`, `rules_version = 1`, `scored = t`.

- [ ] **Step 4: Verify idempotency (no drift → no work)**

Run `npm run fetcher:dev` again.
Expected: **no** `[score 552096]` line (all predictions already match reg + rules version → skipped).

- [ ] **Step 5: Clean up throwaway prediction (if inserted in Step 1)**

```bash
docker exec tip-manager-postgres psql -U postgres -d tip_manager -c \
"delete from user_predictions where match_id = 552096 and home_score = 1 and away_score = 1 and user_id = (select id from users limit 1);"
```
(Skip if the prediction was real. Only delete the throwaway you inserted.)

- [ ] **Step 6: Final typecheck**

Run: `npx tsc --noEmit`
Expected: no errors across the whole change.

---

## Self-Review Notes

- **Spec coverage:** audit columns (Task 1/3), regulation scoring / fix #2 (Task 5), auto re-score / fix #3 (Task 3 reconcile + Task 8 Step 2), leaderboard consistency / fix #4 (Task 3 scoreboard + Task 2 single result), 3-match recompute (Task 8), card 90'/120'/pens (Task 7). All covered.
- **Out of scope (unchanged):** `AWARDED` status, award performance, cancellation reversal — per spec.
- **Type consistency:** `reconcilePointsForFinishedMatch(matchId, regHome, regAway, rulesVersion?)` defined in Task 3, called in Task 5; `MatchUpsertInput` reg/pen/duration defined in Task 4, populated in Task 5; `Score.regularTime`/`penalties` defined in Task 6, consumed in Task 7; `scorePrediction` defined in Task 2, used in Task 3.
