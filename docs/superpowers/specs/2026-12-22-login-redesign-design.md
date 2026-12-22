# Login redesign — design

**Date:** 2026-12-22
**Status:** Approved (design), implementation plan next

## Intent

The owner used sign-in and sign-up and found them inconvenient. The goal: a player gets in
quickly, never loses access, and lands where they were going so they can make a pick.

## Problems today

1. Sign-up has four fields and a checkbox. On a 375×812 phone the submit button is at 950 px.
2. Sign-in accepts only the username, although sign-up asks for an email.
3. A forgotten password cannot be recovered. The app sends no email at all, but the form
   promises recovery. `/forgot-password` returns 404.
4. Google players get a generated username (`mark_3f2a`) and cannot change it.
5. Sign-in always ends on `/dashboard`; a link to a match is lost.
6. "Keep me signed in" does nothing. Terms and privacy are plain text, not links.

## Goals

- Sign-up is Google, or email + password. The submit button is visible without scrolling on 375×812.
- Everyone chooses their own username once, including Google players.
- Sign-in accepts email or username. Existing accounts and sessions keep working.
- Password recovery by email.
- Telegram sign-in is removed.
- After sign-in the player returns to the page they asked for.

## Non-goals

- No email verification at sign-up and no notification emails.
- No profile page and no later username change.
- No new visual style: the current "Stadium" look stays.
- Landing texts about Telegram mini-apps, widgets and private leagues are a separate task.

## Anti-goals

- Nobody can learn from the site whether an email is registered through recovery.
- Nobody but the owner of the mailbox can take over an account.

## Approaches

| | Trade-off |
|---|---|
| **1. Email + password, username as a second step** (chosen) | Fixes all problems; most work |
| 2. One-time code by email, no passwords | No recovery needed, but every sign-in waits for an email, which is bad right before kickoff |
| 3. Keep the form, add recovery, remove Telegram | Fastest, but the long form and random usernames stay |

The owner chose 1.

## Decided by the owner

- Email, password, and a username step.
- Password recovery is added.
- Telegram sign-in goes away at once, with no transition. Three accounts have only Telegram;
  the owner confirmed that nobody really played, so losing access to them is acceptable.

## Screens

```
/signup                      /welcome (once)             /login
[ Continue with Google ]     What should we call you?    [ Continue with Google ]
──────── or ────────         [ mark          ] free      ──────── or ────────
Email     [          ]       [ Start playing ]           Email or username [      ]
Password  [          ]                                   Password          [      ]
[ Create account ]                                       [ Sign in ]
By creating an account you                               Forgot password?   Create account
accept the Terms and Privacy

/forgot-password             /reset-password?token=…
Email [          ]           New password [          ]
[ Send the link ]            [ Save and sign in ]
→ "If this email has an      Expired or used link → message + link to /forgot-password
   account, we sent a link"
```

- The tag field leaves sign-up. Existing tags stay stored and are still shown.
- "Keep me signed in" is removed. A session lasts 30 days from sign-in (now 14).
- The terms checkbox becomes one line of text with links to `/terms` and `/privacy`.
- All texts exist in Russian and English, including the emails, the validation messages of these
  forms and the preview panel on the right, which is English-only today.

## Behaviour

### Username step
- New column `users.username_chosen_at` (nullable). A new account gets a generated unique
  username and `NULL`.
- The migration keeps `NULL` only for accounts with a Google or Telegram id whose username has the
  generated form (`_` + 4–12 hex digits at the end). All others get `created_at`: they typed the
  username themselves, even if Google linking dropped their password later.
- Linking Google to an existing account does not reopen the choice.
- While it is `NULL`, every page under `(protected)` redirects to `/welcome`. `/welcome` itself
  needs a session and redirects away when the username is already chosen.
- The field is prefilled with a free suggestion from the email local part. Rules stay:
  `a-z 0-9 _`, 2–32 characters, unique, live check through the existing endpoint.
- The leaderboard hides accounts with `NULL` and no predictions, so unfinished sign-ups and the
  abandoned Telegram accounts do not fill it.

### Sign-in
- An identifier with `@` is an email, otherwise a username (usernames cannot contain `@`).
- Emails are stored and compared in lower case. The Google callback does not lower-case them
  today; it must. The migration lower-cases existing emails and skips a pair that would collide,
  because a failed migration takes the site down. The owner checks for such pairs before release.
- One error text for a wrong identifier or password. The password is checked before the ban, and
  an unknown identifier is checked against a dummy hash, so neither text nor timing shows whether
  an email exists. Today the ban is reported before the password check.
- Accepted: sign-up still says that an email is taken. Hiding it needs email verification.

### Return to the requested page
- `middleware.ts` puts the requested path in a request header, because a server layout cannot
  read it. The `(protected)` layout redirects to `/login?next=<path>`.
- `next` survives switching between sign-in and sign-up, Google (short-lived cookie next to
  `oauth_state`) and `/welcome`.
- Only a same-site target is accepted. Resolve it with `new URL(next, APP_ORIGIN)`, require the
  same origin, and keep only path and query. A text check is not enough: browsers drop tabs and
  line breaks, so `/<TAB>/evil.com` becomes another site. The resulting path must not start with
  `//` either: `/.//evil.com` keeps the origin but resolves to `//evil.com`. Anything else means
  `/dashboard`.

### Password recovery
- New table `password_reset_tokens`: `id`, `user_id` (cascade delete), `token_hash` (unique,
  SHA-256), `expires_at`, `used_at`, `created_at`. The token is 32 random bytes and is never
  stored or logged in plain form.
- A link works for 1 hour and once. A new request cancels earlier links of that account.
- `/forgot-password` always gives the same answer. The email goes out after the response
  (`after()`), so timing does not reveal the account either.
- Limits: 5 requests per IP per 10 minutes (existing limiter); 3 links per account per hour and
  90 per day for the whole site, both counted in `password_reset_tokens`, so a restart does not
  reset them. Reaching the daily limit is logged as an error.
- Accepted: an attacker who registers many addresses can use up the daily limit. Recovery then
  waits until the next day. A captcha is the next step if that ever happens.
- Opening the link changes nothing, because mail scanners open links. Only submitting the form
  uses the token, in one transaction with the password update.
- After success: new password hash, `email_verified_at` set (the mailbox is proven), all other
  sessions closed, the player signed in and sent on.
- A Google-only account may set a password this way. Banned and deleted accounts get no email.

### Closing sessions
- New column `users.session_version` (default 0), copied into the session cookie at sign-in.
  `getSession()` already loads the user; it now also compares versions. A cookie without a
  version counts as 0, so nobody is signed out by the release.
- A password reset increments it. So does linking Google when the unproven password is dropped,
  which closes the `shortcut:` noted in `userRepository.linkGoogleId`.

### Email
- Resend over its HTTP API with `fetch`; no new dependency. Hetzner blocks ports 25 and 465.
  The free plan allows 100 emails a day and 3,000 a month.
- `RESEND_API_KEY` goes through GitHub secrets, the deploy workflow and compose, like the Google
  secrets. `MAIL_FROM` is not a secret and has its default in compose.
- The sending domain is the subdomain `mail.pickthescore.app`; existing mail forwarding on the
  apex (Namecheap MX and SPF) is not touched.
- Links are built from `APP_ORIGIN` only, never from request headers.
- Without a key: development prints the link to the server log; production logs an error without
  the link, and the player sees the usual answer.

### Telegram removal
- Remove the button, the callback route, `lib/oauth/telegram.ts`, the env variables, the workflow
  and compose entries, the messages of the sign-in screens and the README lines.
- The `telegram_id` database column stays, unused, so an account can still be restored by hand.

### Terms and privacy
- Two short pages in both languages that describe what the app really does: stored data (email,
  username, picks, password hash), the session cookie, Google and Resend as processors, and how
  to ask for deletion. The owner reviews the text; it is not legal advice.
- Contact address: `support@pickthescore.app` (proposal). The owner confirms that mail to it arrives.

## Tests

Unit: `next` validation with control characters, identifier parsing, ban and unknown-account answers, token lifecycle (expired, used, replaced, unknown),
session version check, same answer for known and unknown emails, no token in logs.
By hand on a production build with a temporary database: every screen on 375×812 and desktop in
both languages; sign-up → username → match; recovery end to end; an old session cookie still works.

## Release order

1. The owner checks production for emails that differ only in letter case. Expected: none.
2. The owner creates the Resend account, adds its DNS records in Cloudflare, and puts the key in
   GitHub secrets.
3. Merge and deploy; the migration runs at container start.
4. The owner recovers their own password once on production.
5. The owner removes the Telegram secrets from GitHub and the server `.env`.

## Calls made while writing (not the owner's words)

30-day session; tag field removed from sign-up; Resend and `mail.pickthescore.app`; the limits
above; `telegram_id` stays in the database; unfinished accounts hidden from the leaderboard;
no username change after the first choice; the contact address.

## Left to the builder

File layout, exact wording, visual details within the current style, and how the work is split
into pull requests.
