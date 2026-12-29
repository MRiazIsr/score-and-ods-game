# Pick The Score

Football score-prediction app. Users browse competitions, view fixtures, and submit exact-score predictions for upcoming matches. Finished matches are scored automatically and feed a leaderboard.

Scoring rule (`src/app/server/services/ScoringService.ts`): 3 points for an exact score, 2 for the correct goal difference, 1 for the correct outcome, 0 otherwise. Scores are compared against regulation time.

## Tech stack

- **Framework**: Next.js 15 (App Router, `output: "standalone"`), React 19, TypeScript
- **Styling**: TailwindCSS 3
- **i18n**: next-intl (`messages/en.json`, `messages/ru.json`)
- **Database**: PostgreSQL 16 via Prisma 7
- **Auth**: iron-session cookie sessions; password (argon2id), Google OAuth
- **Data sources**: [football-data.org](https://www.football-data.org/) v4 API; the NHL's own web API (`api-web.nhle.com`, no key, undocumented)
- **Runtime/tooling**: bun (install + build), Node 24 (production runtime)
- **Hosting**: Docker image on a Hetzner VPS, behind Caddy and Cloudflare

## Local setup

Prerequisites: bun, Docker + Docker Compose, Node 24.

```bash
bun install
cp .env.example .env      # then fill in the values
docker compose up -d      # Postgres 16 on host port 5435
bunx prisma migrate dev   # apply migrations
bunx prisma generate      # generate the client, also after every schema change
bun run dev               # http://localhost:3000
```

`bun run dev` uses Turbopack; `bun run dev-no-turbo` is the fallback.

### Environment variables

See `.env.example` for the authoritative list. Summary:

| Variable | Purpose |
| --- | --- |
| `SESSION_PASSWORD`, `SESSION_COOKIE_NAME` | iron-session secret and cookie name |
| `DATABASE_URL` | Postgres connection string (local default points at port 5435) |
| `API_KEY`, `API_URL` | football-data.org credentials, used by the fetcher |
| `NEXT_PUBLIC_API_URL` | Client-side API base URL |
| `APP_ORIGIN` | Public origin, the only host OAuth redirects may go to |
| `RESEND_API_KEY`, `MAIL_FROM` | Password recovery letters through Resend; without them "Forgot password?" is hidden |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google OAuth |
| `HETZNER_OBJECT_STORAGE_*` | Private bucket for the banners and avatars of private leagues; without all of them uploading is hidden. Backups do not use it, they stay on the server's disk |
| `BACKUP_AGE_PUBLIC_KEY` | age public key used to encrypt DB dumps |

Google is optional locally: without its variables the button leads back to the sign-in page with a message.

## Scripts

| Script | Does |
| --- | --- |
| `dev` / `dev-no-turbo` | Next dev server (with / without Turbopack) |
| `build` / `start` | Production build / run |
| `lint` | ESLint (`eslint-config-next`) |
| `prisma:generate`, `prisma:migrate:dev`, `prisma:migrate:deploy`, `prisma:studio` | Prisma helpers |
| `fetcher:dev` | Run the fetcher from source via tsx |
| `fetcher:build` | Bundle the fetcher with esbuild to `dist/fetcher/index.js` |
| `fetcher:run` | Run the bundled fetcher |

## Fetcher

`scripts/fetcher/` syncs football-data.org into Postgres: competitions, seasons, teams, players, matches, standings and top scorers. It runs one full cycle over the competition IDs in `CompetitionsEntity.competitionsIdArray`, awards points on `FINISHED` matches in a batched transaction per match, then exits (exit code 1 if any competition or the NHL step failed, 2 on a fatal error).

The NHL step comes last and has its own `nhl_*` tables: the weeks around today every hour, and also the whole season once a day. Predictions are scored against regulation time; NHL has no rounds, so a round is a week. The odds of today's games come from the NHL too (`/partner-game/US/now`): every hour they are refreshed, the week opens for betting and the slips are settled. Betting on a game closes when its odds are older than 3 hours.

In production it is a systemd oneshot unit (`deploy/fetcher.service`) executed inside the running `app` container, triggered by `deploy/fetcher.timer`: 5 minutes after boot and hourly thereafter, with `Persistent=true` so missed runs catch up.

## Points

A prediction earns 3 for the exact score, 2 for the goal difference and 1 for the outcome. That is `standardRules` in `src/app/server/modules/scoring`, the default adapter of every league. The owner of a league can set own points (`ownRules`, stored in `private_leagues.scoring`); then the table, the prizes, the posts, the mini app and the widget of that league count by them. The leaderboards of the site always use ours. New rules are one more adapter there.

## Leagues in a Telegram channel

Telegram is a module of a league: its owner switches it on in the tab "Telegram", connects a channel through the bot, and chooses the games and the times of the posts. The bot posts the matches of the league's tournaments, results and the table; subscribers predict in a mini app. While it is on, only the posted matches count in the league. Switched off, every match counts again; players, posts and settings stay (`channel_leagues.is_on`).

The code is in `src/app/server/modules/telegram`. It knows matches only through `modules/matches`, which has one adapter for each sport; the table of a league is in `modules/leagues/table.ts`.

The feature is off (no tab) until all four variables are set:

| Variable | Purpose |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token of the bot from BotFather; also checks the signature of the mini app's data |
| `TELEGRAM_BOT_USERNAME` | Username of the bot without `@` |
| `TELEGRAM_APP_NAME` | Short name of the mini app in BotFather, the last part of `t.me/<bot>/<app>` |
| `TELEGRAM_WEBHOOK_SECRET` | Secret that Telegram sends with every webhook request |

## Deployment

Push to `main` triggers `.github/workflows/deploy.yml`:

1. Build the multi-stage `Dockerfile` (bun deps → `prisma generate` + `bun test` + `next build` + `fetcher:build` → slim Node 24 runtime) and push it to GHCR tagged with the commit SHA and `latest`. Build-time secrets are passed as BuildKit secret files.
2. SSH to the Hetzner VPS, sync `deploy/*` into `/opt/pckthscr/`, pin `IMAGE_TAG` to the SHA in `.env`, `docker compose pull`, then `release.sh`: it starts the new version next to the old one, waits until it answers, switches Caddy to it and stops the old one. Last, install the systemd units and enable the timers.

The container entrypoint runs `prisma migrate deploy` before starting the server; if migration fails the deploy fails and the previous version stays live. Migrations run while the previous version still serves the site, so they must not break it. The rules and the rollback are in [`deploy/README.md`](deploy/README.md).

The host runs Caddy on port 443 reverse-proxying to the live app container on 127.0.0.1:3001 or 3002. Cloudflare is in front and connects to Caddy over HTTPS. A daily `backup.timer` takes an age-encrypted `pg_dump`. Operational details, restore procedure and the go-live checklist live in [`deploy/README.md`](deploy/README.md), [`deploy/RESTORE.md`](deploy/RESTORE.md) and [`deploy/CHECKLIST.md`](deploy/CHECKLIST.md).

There is no admin UI: admin/ban flags are toggled directly in Postgres (see `deploy/README.md`).

## Security headers

`next.config.ts` sets `X-Content-Type-Options` and `Referrer-Policy` on all routes, and `X-Frame-Options: DENY` on all routes except `/tg`, the Telegram mini app. `/tg` has `Content-Security-Policy: frame-ancestors` with the addresses of Telegram Web instead, because Telegram Web opens it in a frame. The whole `.app` zone is HSTS-preloaded in browsers. No other `Content-Security-Policy` is set yet — remote crests and Next.js inline styles/scripts need one written and verified against a staging deploy first.

## History

The app previously ran on AWS DynamoDB + Lambda. The April 2026 migration to PostgreSQL + Prisma on Hetzner is documented in [`docs/MIGRATION-2026-04-24.md`](docs/MIGRATION-2026-04-24.md).
