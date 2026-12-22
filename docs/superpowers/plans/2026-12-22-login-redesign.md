# Login Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Short sign-up (Google or email + password), a one-time username step, sign-in by email or username, password recovery by email, return to the requested page, and no Telegram sign-in.

**Architecture:** Auth decisions live in plain modules (`lib/auth/*`, `services/auth/*`) that unit tests can load; `"use server"` files only parse the form, call them and redirect. The session cookie gains a version that is compared with the user row on every request. Recovery tokens are stored as hashes; the email is sent after the response.

**Tech Stack:** Next.js 15.5 (App Router), Prisma 5 + PostgreSQL 16, iron-session 8, argon2, zod 3, next-intl 4, bun test. Email: Resend HTTP API through `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-22-login-redesign-design.md`

## Global Constraints

- No new dependencies.
- Session lasts 30 days. Recovery link: 1 hour, single use, 32 random bytes, stored as SHA-256 only.
- Limits: 5 recovery requests per IP per 10 minutes, 3 links per account per hour, 90 links per day for the site.
- Username rules: `a-z 0-9 _`, 2–32 characters, unique.
- `/forgot-password` gives one and the same answer for known, unknown and banned accounts.
- Never log a recovery link in production, a token, a password or an API key.
- Every user-facing text exists in `messages/ru.json` and `messages/en.json` with the same keys. The default language is Russian.
- Colors only through the tokens in `src/app/globals.css`. The look of `AuthShell` stays.
- Test files mock only `@/app/server/db/client`. bun keeps `mock.module` for the whole run, so mocking a repository or a service breaks other test files.
- Tests must pass with and without `NODE_ENV=production`: `bun test && NODE_ENV=production bun test`.
- Quick check after each task: `npx tsc --noEmit --incremental false && npx eslint src scripts`, both without output.
- Local database: container `pckthscr-postgres`, port 5435. Use a throwaway database `login_tmp`, never `tip_manager`. Drop it at the end.
- Work on the branch `feat/login-redesign` from fresh `origin/main`. Never push to `main`: that deploys production.

## Review Focus

1. The recovery form is sent twice or from two tabs: the first password wins, the second gets "link no longer works" (Task 6).
2. Google sign-in drops an unproven password and raises the session version: the session opened by that same sign-in must stay valid (Task 3).
3. An existing Google player wants to keep the current username: the form accepts it and does not call it taken (Task 5).
4. Two players submit the same username, or two sign-ups the same email, at the same moment: one gets "taken", not a generic failure (Tasks 4 and 5).
5. An email is typed with capitals or spaces on sign-in or recovery: the account is found (Tasks 4 and 6).

---

## File Structure

| File | Responsibility |
|---|---|
| `prisma/migrations/20261223000000_login_redesign/migration.sql` | columns, token table, data fixes |
| `src/app/lib/auth/nextPath.ts` | validate and carry the return path |
| `src/middleware.ts` | pass the requested path to server layouts |
| `src/app/lib/auth/openSession.ts` | write a signed-in session |
| `src/app/lib/auth/sessionVersion.ts` | decide whether a session is still valid |
| `src/app/server/services/auth/AuthService.ts` | sign-up, sign-in, Google |
| `src/app/server/services/auth/PasswordResetService.ts` | recovery rules |
| `src/app/server/db/repositories/passwordResetRepository.ts` | token storage |
| `src/app/server/services/mail.ts` | send one email through Resend |
| `src/app/server/services/passwordResetMail.ts` | text of the recovery email |
| `src/app/client/lib/useUsernameAvailability.ts` | live username check, moved out of sign-up |
| `src/app/welcome/`, `forgot-password/`, `reset-password/`, `terms/`, `privacy/` | new pages |

---

### Task 1: Database

**Files:**
- Modify: `prisma/schema.prisma` (model `User`, new model `PasswordResetToken`)
- Create: `prisma/migrations/20261223000000_login_redesign/migration.sql`

**Interfaces:**
- Produces: `User.usernameChosenAt: Date | null` (`username_chosen_at`), `User.sessionVersion: number` (`session_version`, default 0), model `PasswordResetToken { id, userId, tokenHash, expiresAt, usedAt, createdAt }` mapped to `password_reset_tokens`, unique `tokenHash`, indexes on `[userId, createdAt]` and `[createdAt]`, cascade delete with the user.
- `telegramId` stays in the schema with the comment `Unused since the login redesign; kept so an account can be restored by hand.` Removing it would make the next `prisma migrate dev` drop the column.

- [ ] **Step 1: Edit the schema and write the migration.** Table and columns follow the schema; the data part is exactly:

```sql
-- NULL = the username was generated and the player still has to choose one.
UPDATE "users" SET "username_chosen_at" = "created_at"
WHERE NOT (
    ("google_id" IS NOT NULL OR "telegram_id" IS NOT NULL)
    AND "username" ~ '_([0-9a-f]{2}){2,6}$'
);

-- Emails are compared in lower case from now on. A colliding pair is skipped:
-- a failed migration would keep the site down.
UPDATE "users" u SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email")
  AND NOT EXISTS (
      SELECT 1 FROM "users" o WHERE o."id" <> u."id" AND lower(o."email") = lower(u."email")
  );
```

- [ ] **Step 2: Check that schema and migrations agree.** Create `login_tmp` and `login_shadow`, then run
`npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "postgresql://postgres:postgres@localhost:5435/login_shadow" --exit-code`
Expected: `No difference detected.`, exit code 0. Drop `login_shadow`.

- [ ] **Step 3: Check the data part.** In `login_tmp` apply the four older `migration.sql` files with `psql`, insert the rows below, apply the new file.

| username | google_id | telegram_id | email | expected chosen | expected email |
|---|---|---|---|---|---|
| `mark` | – | – | `Mark@X.com` | set | `mark@x.com` |
| `mark_3f2a` | g1 | – | `a@x.com` | NULL | same |
| `anna` (Google linked later) | g2 | – | `b@x.com` | set | same |
| `team_beef` (password only) | – | – | `c@x.com` | set | same |
| `tg_12ab` | – | t1 | – | NULL | NULL |
| `dup1` / `dup2` | – | – | `D@x.com` / `d@x.com` | set | both unchanged |

Expected: the table above; every `session_version` is 0. Recreate `login_tmp` afterwards with `prisma migrate deploy`.

- [ ] **Step 4:** `npx prisma generate`, quick check, commit `feat(db): username choice, session version, password reset tokens`.

---

### Task 2: Remove Telegram sign-in

**Files:**
- Delete: `src/app/api/auth/telegram/`, `src/app/lib/oauth/telegram.ts`, `src/app/client/components/ui/TelegramLoginButton.tsx`
- Modify: `SocialAuthBlock.tsx`, `SocialButton.tsx` (drop the `telegram` icon and the unused `disabled` and `title` props), `AuthService.ts`, `userRepository.ts` (drop `findByTelegramId`, `telegramId`), `messages/*.json` (`auth.social.continueTelegram`), `.env.example`, `README.md`, `Dockerfile`, `.github/workflows/deploy.yml`, `.github/workflows/pr-check.yml`, `deploy/docker-compose.yml`

**Interfaces:**
- Produces: `AuthService.signInWithGoogle(input: { googleId: string; email: string | null; emailVerified: boolean; usernameHint: string }): Promise<SessionUser>` replaces `upsertOAuthUser` (Task 3 changes the return type). `userRepository.createWithGoogle(data: { username: string; email: string | null; googleId: string }): Promise<User>` replaces `createOAuth`.

- [ ] **Step 1:** Make the changes. Landing texts and `src/app/page.tsx` stay untouched.
- [ ] **Step 2:** Run `git grep -ni telegram -- . ':!docs' ':!prisma/migrations' ':!bun.lock'`
Expected: only `src/app/page.tsx`, the landing, hero and nav keys and `auth.signup.fields.tagHint` in `messages/*.json` (goes in Task 4), and `telegramId` with its comment in `schema.prisma`.
- [ ] **Step 3:** `bun test`, quick check, commit `feat(auth)!: remove Telegram sign-in`.

---

### Task 3: Session version and session opening

**Files:**
- Create: `src/app/lib/auth/sessionVersion.ts`, `src/app/lib/auth/openSession.ts`
- Modify: `src/app/lib/auth/types.ts`, `definitions.ts` (`ttl: 60 * 60 * 24 * 30`), `src/app/actions/auth.ts`, `AuthService.ts`, `userRepository.ts`, `src/app/api/auth/google/callback/route.ts`
- Test: `src/app/lib/auth/sessionVersion.test.ts`, `src/app/server/services/auth/AuthService.test.ts`, `userRepository.test.ts`

**Interfaces:**
- Produces:
  - `SessionData` gains `sessionVersion?: number` and `needsUsername?: boolean` (refreshed by `getSession()` on every call).
  - `type SignedIn = { sessionUser: SessionUser; sessionVersion: number }` in `types.ts`; `createUser`, `signIn` and `signInWithGoogle` return `Promise<SignedIn>`.
  - `isSessionCurrent(user: Pick<User, "isBanned" | "sessionVersion"> | null, cookieVersion: number | undefined): boolean`
  - `openSession(account: SignedIn): Promise<void>`: the only place that sets `isLoggedIn`, `user` and `sessionVersion`; keeps `locale`.
  - `userRepository.linkGoogleId(...)` returns the updated `User`.

- [ ] **Step 1: Failing tests.**

```ts
// sessionVersion.test.ts
const user = { isBanned: false, sessionVersion: 0 };
expect(isSessionCurrent(user, undefined)).toBe(true); // cookie from before the release
expect(isSessionCurrent(user, 0)).toBe(true);
expect(isSessionCurrent({ ...user, sessionVersion: 1 }, undefined)).toBe(false);
expect(isSessionCurrent({ ...user, sessionVersion: 1 }, 0)).toBe(false);
expect(isSessionCurrent({ ...user, isBanned: true }, 0)).toBe(false);
expect(isSessionCurrent(null, 0)).toBe(false);

// userRepository.test.ts: linking to an unverified account also has
expect(lastData().sessionVersion).toEqual({ increment: 1 });
// linking to a verified account stays exactly { googleId: "g1" }

// AuthService.test.ts: "Google sign-in that drops a password returns the raised version"
// prisma.user.findFirst: null for googleId, then { id: "u1", sessionVersion: 0, emailVerifiedAt: null, isBanned: false, … }
// prisma.user.update resolves to the same user with sessionVersion: 1
expect((await service.signInWithGoogle(input)).sessionVersion).toBe(1);
```

- [ ] **Step 2:** `bun test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** `getSession()` uses `isSessionCurrent(user, session.sessionVersion)` in place of the ban check and sets `session.needsUsername = user.usernameChosenAt === null`. A database error keeps the session and leaves `needsUsername` unset. Delete the `shortcut:` comment in `linkGoogleId`. Both actions and the Google callback call `openSession`.
- [ ] **Step 4:** `bun test`, expected PASS; quick check; commit `feat(auth): session version, 30-day sessions`.

---

### Task 4: Sign-up and sign-in rules

**Files:**
- Modify: `definitions.ts`, `types.ts`, `FormFieldsKeysEntity.ts`, `AuthService.ts`, `userRepository.ts`, `actions/auth.ts`, `lib/oauth/google.ts`, `signup/page.tsx`, `login/LoginForm.tsx`, `PasswordInput.tsx`, `AuthPreviewPanel.tsx`, `messages/*.json`
- Test: `AuthService.test.ts`, `src/app/lib/auth/definitions.test.ts`

**Interfaces:**
- Produces:
  - `SignUpInput = { email: string; password: string }`, `SignInInput = { identifier: string; password: string }`; form fields `email`, `password`, `identifier`.
  - `PasswordSchema` exported from `definitions.ts` (used in Task 6).
  - zod messages are keys under `auth.validation`: `emailInvalid`, `passwordMin`, `passwordLetter`, `passwordNumber`, `passwordSpecial`, `usernameFormat`, `required`; the actions translate them.
  - A new account gets `usernameChosenAt: null` and a username from `generateUniqueUsername(<email local part>)`.

- [ ] **Step 1: Failing tests** in `AuthService.test.ts` (names and assertions):

```ts
// "signs in by email": identifier "mark@x.com" → prisma.user.findFirst called with where.email "mark@x.com"
// "signs in by username": identifier "mark" → where.username "mark"
// "an unknown account costs a password check": argon2.verify is called once, rejects "Invalid credentials"
// "a Google-only account answers like a wrong password": passwordHash null → "Invalid credentials", verify called once
// "a banned account is named only after the right password":
//     wrong password → "Invalid credentials"; right password → "Account suspended"
// "two sign-ups with one email at once": prisma.user.create rejects with code "P2002", meta.target ["email"]
//     → "User with this email already exists"
```
Spy on `argon2.verify` with `spyOn`, not with `mock.module`. In `definitions.test.ts`: `SignInFormSchema.parse({ identifier: "  Mark@X.com ", password: "x" }).identifier` is `"mark@x.com"`; `SignUpFormSchema` lower-cases and trims the email the same way; password `"short"` gives `["passwordMin", "passwordNumber", "passwordSpecial"]`.

- [ ] **Step 2:** `bun test`. Expected: FAIL.
- [ ] **Step 3: Implement the rules.** The dummy hash is `argon2.hash` of a constant, computed once per process. Sign-in checks the password length only for being non-empty. `fetchProfile` returns the email in lower case. The rate-limit subject is the email or the identifier. A failed sign-up returns only the email to the form, never the password.
- [ ] **Step 4: Forms.** Sign-up: Google, email, password, button, then the line "Создавая аккаунт, вы принимаете [условия] и [политику конфиденциальности]." / "By creating an account you accept the [Terms] and [Privacy policy]." with links to `/terms` and `/privacy`. Sign-in: label "Email или никнейм" / "Email or username", no "keep me signed in". Remove the tag, username and checkbox fields and every message key that becomes unused. Translate the title of `ErrorNotification` on these forms ("Ошибка" / "Error"), the two eye-button labels of `PasswordInput`, and all texts of `AuthPreviewPanel` (keys under `auth.preview`).
- [ ] **Step 5:** `bun test`, expected PASS; quick check; the ru/en key sets are equal; commit `feat(auth): sign up with email and password, sign in with email or username`.

---

### Task 5: Username step

**Files:**
- Create: `src/app/welcome/page.tsx`, `src/app/welcome/WelcomeForm.tsx`, `src/app/client/lib/useUsernameAvailability.ts` (moved from `signup/page.tsx`)
- Modify: `userRepository.ts`, `actions/auth.ts`, `definitions.ts` (`UsernameSchema`), `src/app/(protected)/layout.tsx`, `messages/*.json`
- Test: `userRepository.test.ts`

**Interfaces:**
- Produces:
  - `userRepository.suggestUsername(seed: string): Promise<string>`
  - `userRepository.chooseUsername(userId: string, username: string): Promise<"ok" | "taken" | "alreadyChosen">`
  - server action `chooseUsername(state: FormState, formData: FormData): Promise<FormState>`
  - `useUsernameAvailability(value: string, ownUsername?: string): AvailabilityState`

- [ ] **Step 1: Failing tests.**

```ts
// suggestUsername
// free "mark" → "mark"; "mark" taken → "mark2"; "mark" and "mark2" taken → "mark3"
// "a" → "player"; "марк" → "player"; 40 × "x" with the first choice taken → 32 characters, ends with "2"
// chooseUsername
// updateMany called with where { id: "u1", usernameChosenAt: null } and data { username: "mark", usernameChosenAt: <Date> }
// count 1 → "ok"; count 0 → "alreadyChosen"; rejects with code "P2002" → "taken"
// "keeping the current username works": username equal to the current one, count 1 → "ok"
// findAllForLeaderboard
// where has OR: [{ usernameChosenAt: { not: null } }, { predictions: { some: {} } }]
```

- [ ] **Step 2:** `bun test`. Expected: FAIL.
- [ ] **Step 3: Implement.** After 99 numbered tries `suggestUsername` falls back to `generateUniqueUsername`. The action updates `session.user.userName`, saves the session and redirects. The hook reports `ownUsername` as `"available"` without a request.
- [ ] **Step 4: Page and gate.** The `(protected)` layout redirects to `/welcome` when `session.needsUsername`. `/welcome` redirects to `/login` without a session and to `/dashboard` when the username is already chosen. The field is prefilled with `suggestUsername(<email local part, or "player">)`. Heading "Как тебя называть?" / "What should we call you?", button "Начать играть" / "Start playing", hint "Так тебя увидят другие игроки. Потом изменить нельзя." / "Other players will see this name. You cannot change it later."
- [ ] **Step 5:** `bun test`, expected PASS; quick check; commit `feat(auth): choose a username once after the first sign-in`.

---

### Task 6: Password recovery

**Files:**
- Create: `passwordResetRepository.ts`, `PasswordResetService.ts`, `mail.ts`, `passwordResetMail.ts`, `src/app/forgot-password/page.tsx`, `src/app/reset-password/page.tsx` with their form components
- Modify: `src/app/lib/oauth/url.ts`, `actions/auth.ts`, `messages/*.json`, `.env.example`, `README.md`, `.github/workflows/deploy.yml`, `deploy/docker-compose.yml`
- Test: `PasswordResetService.test.ts`, `mail.test.ts`, `url.test.ts`, `passwordResetRepository.db.test.ts`

**Interfaces:**
- Consumes: `SignedIn`, `openSession` (Task 3), `PasswordSchema` (Task 4).
- Produces:
  - `publicUrl(path: string): URL` in `lib/oauth/url.ts`: `APP_ORIGIN`; without it `http://localhost:${PORT ?? 3000}` in development and an exception in production. Never reads request headers.
  - `sendMail(mail: { to: string; subject: string; text: string; html: string }): Promise<void>`: `POST https://api.resend.com/emails`, bearer `RESEND_API_KEY`, `from` = `MAIL_FROM`, 10 s timeout, throws on a non-2xx answer. Without a key: development prints `text`, production throws `RESEND_API_KEY is not set`.
  - `passwordResetRepository`: `countSince(since: Date, userId?: string): Promise<number>`; `issue(userId: string, tokenHash: string, expiresAt: Date): Promise<void>` (cancels earlier unused tokens in the same transaction); `isUsable(tokenHash: string): Promise<boolean>`; `consume(tokenHash: string, passwordHash: string): Promise<User | null>`
  - `new PasswordResetService(deps?: Partial<{ tokens: typeof passwordResetRepository; findByEmail: (email: string) => Promise<User | null>; sendMail: typeof sendMail }>)` with `request(email: string, renderMail: (url: string) => { subject: string; text: string; html: string }): Promise<void>`, `isUsable(token: string): Promise<boolean>`, `reset(token: string, password: string): Promise<SignedIn | null>`
  - server actions `requestPasswordReset`, `resetPassword`, both `(state: FormState, formData: FormData) => Promise<FormState>`

- [ ] **Step 1: Failing service tests** with in-memory `tokens` and a recording `sendMail`:

```ts
// "sends one link to a known account": 1 mail, link starts with "<APP_ORIGIN>/reset-password?token=",
//     the stored hash is not in the mail, sha256(token from the mail) equals the stored hash
// "unknown, banned: no mail, no error, no token row"
// "at most 3 links per account per hour": 4 requests → 3 mails
// "at most 90 links per day": countSince(day) = 90 → no mail, one logged error
// "a failed mail is logged without the link and does not throw"
// "reset with an unusable token returns null and does not hash the password"
// mail.test.ts: request body and headers; 422 → throws, message has "422" and not the key;
//     no key in production → throws; no key in development → prints the text
// url.test.ts: publicUrl ignores headers, throws in production without APP_ORIGIN
```

- [ ] **Step 2: Failing database tests** in `passwordResetRepository.db.test.ts`, wrapped in `describe.skipIf(!process.env.TEST_DATABASE_URL)`, with their own `PrismaClient` for setup:

```ts
// "a token works once": consume → user with the new hash, emailVerifiedAt set, sessionVersion + 1; second consume → null
// "two consumes at the same moment": Promise.all → exactly one user, one null; the password is the winner's
// "expired → null", "unknown → null", "issue cancels the previous link", "banned → null"
// "deleting the user deletes the tokens"
```
Run: `DATABASE_URL=$LOGIN_TMP TEST_DATABASE_URL=$LOGIN_TMP bun test src/app/server/db/repositories/passwordResetRepository.db.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** `consume` claims the token with one `updateMany` (`usedAt: null`, `expiresAt > now`, user not banned or deleted) and continues only when its count is 1, all in one transaction.
- [ ] **Step 4: Actions.** `requestPasswordReset`: limiter key `reset`, 5 per 10 minutes; trim and lower-case the email; load the translations first, then `after(() => service.request(...))`; answer `{ success: true, message: t("sent") }` for every valid email. `resetPassword`: `PasswordSchema`, then `reset`; `null` → "Ссылка больше не работает. Запросите новую." / "This link no longer works. Request a new one."; success → `openSession`, redirect to `/dashboard`.
- [ ] **Step 5: Pages.** Texts as in the spec sketches. `/reset-password` checks `isUsable` while rendering and never changes the token. Both pages set `robots: { index: false }`; `/reset-password` also `referrer: "strict-origin"` (`no-referrer` makes browsers send `Origin: null` with a form submitted before hydration, and Next.js 15 answers that with a 500). The email says that the link works for 1 hour and that an unexpected email can be ignored; it contains nothing typed by a user.
- [ ] **Step 6: Configuration.** `RESEND_API_KEY` in the workflow (`env`, the `ssh` line, the `kv` loop) and in compose as `${RESEND_API_KEY:-}`. `MAIL_FROM` only in compose, default `Pick The Score <no-reply@mail.pickthescore.app>`. Both in `.env.example` and the README table.
- [ ] **Step 7:** `bun test` and the database tests, expected PASS; quick check; commit `feat(auth): password recovery by email`.

---

### Task 7: Return to the requested page

**Files:**
- Create: `src/app/lib/auth/nextPath.ts`, `src/middleware.ts`
- Modify: `(protected)/layout.tsx`, `login/page.tsx`, `LoginForm.tsx`, `signup/page.tsx`, `welcome/*`, `SocialAuthBlock.tsx`, `actions/auth.ts`, `api/auth/google/route.ts`, `api/auth/google/callback/route.ts`
- Test: `src/app/lib/auth/nextPath.test.ts`

**Interfaces:**
- Produces: `safeNextPath(next: string | null | undefined): string`; `withNext(path: string, next: string): string` (adds `?next=` unless it is `/dashboard`); `NEXT_PATH_HEADER = "x-next-path"`; form field and query parameter `next`; cookie `oauth_next`.

- [ ] **Step 1: Failing tests.**

```ts
expect(safeNextPath("/match/5?a=1")).toBe("/match/5?a=1");
for (const bad of [null, undefined, "", "match/5", "https://evil.com", "//evil.com", "/\\evil.com",
    "/\t/evil.com", "/\n/evil.com", "/.//evil.com", "/x/..//evil.com", "javascript:alert(1)", "/" + "a".repeat(600)]) {
    expect(safeNextPath(bad)).toBe("/dashboard");
}
expect(withNext("/login", "/match/5?a=1")).toBe("/login?next=%2Fmatch%2F5%3Fa%3D1");
expect(withNext("/login", "/dashboard")).toBe("/login");
```

- [ ] **Step 2:** `bun test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Resolve against a fixed base, compare origins, then reject a path that starts with `//`; limit 512 characters. The middleware always overwrites `x-next-path` with path and query, without `_rsc`; matcher: `/dashboard`, `/leagues`, `/scoreboard`, `/competition/:path*`, `/match/:path*`.
- [ ] **Step 4: Wire it.** Layout → `/login` and `/welcome` with `next`. Links between sign-in and sign-up, the Google link and the forms carry it. Google: cookie `oauth_next`, same attributes as `oauth_state`; the callback reads both through `NextRequest.cookies`, clears both, and keeps `next` when it returns to `/login` with an error. Call `safeNextPath` where the value is used for a redirect, not only where it is written.
- [ ] **Step 5:** `bun test`, expected PASS; quick check; commit `feat(auth): return to the requested page after sign-in`.

---

### Task 8: Terms and privacy

**Files:**
- Create: `src/app/terms/page.tsx`, `src/app/privacy/page.tsx`, `src/app/client/components/stadium/LegalPage.tsx`
- Modify: `messages/*.json` (`legal.terms`, `legal.privacy`: title, date, list of `{ heading, body }`)

- [ ] **Step 1: Write the texts**, both languages, plain words. Privacy covers: stored data (email, username, optional tag, picks, password only as a hash, Google account id), one session cookie for 30 days with sign-in and language, two helper cookies for 10 minutes during Google sign-in, no advertising or analytics, Google (sign-in), Resend (recovery emails), Cloudflare (traffic) and Hetzner (server), other players see username, tag and points and anonymous pick totals, encrypted backups keep the last 5 days, deletion on request to `support@pickthescore.app`. Terms cover: free game, no money and no prizes, one account per person, no offensive usernames, accounts can be blocked, match data comes from football-data.org and can be late or wrong, the service has no guarantee.
- [ ] **Step 2:** Both pages open without a session in both languages; equal key sets; commit `feat: terms and privacy pages`.

---

### Task 9: Check the whole flow and open the pull request

- [ ] **Step 1:** `bun test`, `NODE_ENV=production bun test`, database tests, quick check, `NODE_ENV=production bun run build`. Expected: all green.
- [ ] **Step 2: By hand** on the production build with `login_tmp`, without `RESEND_API_KEY`, and once with `bun run dev` to get the link from the log:
  - 375×812: the bottom of the submit button on `/signup` and `/login` is at most 812 px; every new screen in Russian and English, desktop and phone.
  - `/match/5` signed out → sign-up → username → `/match/5`.
  - Sign-in by email with capitals and by username; wrong password; ban; sixth attempt.
  - Recovery: same answer for a known and an unknown email; link opened twice, then used; second use refused; a second browser is signed out.
  - A session cookie made by the current `main` build still works after switching to the new build.
  - Google redirect carries `next` in the cookie. The full Google round trip is checked by the owner on production.
- [ ] **Step 3:** Stop the servers, drop `login_tmp`, commit the spec and this plan, push the branch, open the pull request. The description lists the owner's steps from "Release order" in the spec and says **do not merge before the Resend key is in GitHub secrets**. Do not merge.
