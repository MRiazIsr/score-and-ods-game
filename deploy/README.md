# Pick The Score — Hetzner VPS Deployment

Single Hetzner VPS hosting: Postgres + Next.js (via ghcr.io image) + systemd-timer fetcher + systemd-timer channel posts + systemd-timer backup. The server is shared with other small sites; its address is not written here because the repository is public. The system-level Caddy on the host (`/etc/caddy/pickthescore.caddy`) serves the app over HTTPS on port 443, behind Cloudflare.

For the step-by-step go-live checklist, see [CHECKLIST.md](CHECKLIST.md).

## Layout on VPS

```
/opt/pckthscr/
├── docker-compose.yml        # deployed by CI (scp from deploy/docker-compose.yml)
├── .env                      # secrets, 600 perms, NOT in git
├── .age-key                  # age private key, 600 perms, NOT in git
├── active                    # app-blue or app-green, written by release.sh, read by the timers
├── release.sh                # starts a version and switches to it, or rolls back
├── volumes/
│   └── postgres-data/        # bind-mount volume (don't delete)
├── backups/                  # rolling 5 age-encrypted pg_dump files
├── fetcher.service           # systemd unit (deployed by CI)
├── fetcher.timer
├── channel-posts.service
├── channel-posts.timer
├── backup.service
├── backup.timer
├── backup.sh                 # executable (chmod +x after scp)
├── restore-latest.sh
└── RESTORE.md
```

CI copies the `deploy/*` files into `/opt/pckthscr/` and then installs systemd units to `/etc/systemd/system/`.

## First-time setup (manual, once)

Already done via SSH bootstrap:

1. `/opt/pckthscr/` dirs created (`volumes/postgres-data`, `backups`, `fetcher`).
2. `/opt/pckthscr/.age-key` generated via `age-keygen`; public key placed in `.env` as `BACKUP_AGE_PUBLIC_KEY`.
3. `/opt/pckthscr/.env` populated from `deploy/.env.example` with real secrets (mirrors GitHub Actions secrets).
4. `/etc/caddy/pickthescore.caddy` holds the site for `pickthescore.app` and `www` on 443. Its `reverse_proxy` block imports the address of the live app from `/etc/caddy/pickthescore-upstream`, one line such as `to 127.0.0.1:3001`. `release.sh` writes that file and stops if it is missing. `/etc/caddy/Caddyfile.host` imports it next to the neighbours' `Caddyfile.all`, and `caddy.service.d/zzz-pickthescore.conf` starts Caddy with that file. The neighbours' files are not edited.
5. Port 443 is open to everyone because of the neighbours, so the game's site itself drops every connection that does not come from Cloudflare (`remote_ip` in `pickthescore.caddy`). When [Cloudflare changes its ranges](https://www.cloudflare.com/ips/), update that list and run `systemctl reload caddy`; visitors from a missing range get error 520.
6. Cloudflare: domain proxied (orange cloud), SSL mode = Full (strict), no active Origin Rules. The Origin certificate and its private key are in `/etc/caddy/pickthescore-tls/` (`root:caddy`, 640); the certificate is valid until 2041-12-19. The key was made on the server and has no copy: if it is lost, create a new key and certificate.

Subsequent deploys are fully automatic via GitHub Actions.

## Releases and rollback (blue-green)

There are two places for the app: `app-blue` (port 3001) and `app-green` (port 3002). One is live, the other one is stopped and keeps the previous version. A deploy runs `release.sh`:

1. It starts the new version on the free place. The old version still serves the site.
2. It waits until the new version answers and reads the database. If that does not happen, it stops the new version, and the deploy fails. The site stays on the old version.
3. It writes the new address into `/etc/caddy/pickthescore-upstream` and reloads Caddy. The Caddy is shared: open WebSocket connections of the neighbours can reconnect.
4. It stops the old version after its last requests, at most 30 seconds later.
5. It deletes the images of the app that neither place uses. The live and the previous version stay.

**Roll back** to the previous version, with its own image and settings:

```bash
cd /opt/pckthscr && ./release.sh --rollback
```

A second rollback goes forward again. After a failed deploy the free place holds the failed version, so there is nothing to roll back to. The next deploy always takes `main`, so revert the bad change there too.

**Migrations** run when the new version starts, while the old version still works with the same database. A rollback does not undo them. So a migration must not break the version before it:

- Add tables and columns in the same release as the code that uses them. A new column needs a default or must allow `NULL`.
- Delete or rename them one release after the last code that uses them.

**Open pages** keep working after a deploy, because every build uses the same `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (GitHub secret, 32 random bytes in base64). A new key breaks the buttons of the pages that are open at that moment, until they are reloaded. The same happens to a button whose server action was moved or renamed.

**A changed `.env`** reaches the app with `./release.sh`, as a release of the same version.

## Pictures of private leagues (once)

Done on 2026-12-24: the private bucket `pickthescore-league-pictures` in Nuremberg. To set it up again or to change the keys:

1. Hetzner Console → the project → Security → S3 Credentials → Generate credentials. The secret key is shown only once. The pair opens every bucket of the project, so a project of its own is the safest.
2. `bash deploy/setup-pictures.sh` on your computer. It creates the bucket if there is none (Object Storage is paid), tries it out, saves the GitHub secrets `HETZNER_OBJECT_STORAGE_ACCESS_KEY` and `HETZNER_OBJECT_STORAGE_SECRET_KEY` and the variable `HETZNER_OBJECT_STORAGE_BUCKET_AVATARS`, and starts a deploy.

For another location set `HETZNER_OBJECT_STORAGE_ENDPOINT` and `HETZNER_OBJECT_STORAGE_REGION` in `/opt/pckthscr/.env`.

Removing an offensive picture. The file has its own address, so clearing the columns alone does not hide it:

1. `SELECT avatar_key, banner_key FROM private_leagues WHERE id = '...';`
2. Hetzner Console → the bucket → delete the files with these names.
3. Cloudflare → Caching → Purge → `https://pickthescore.app/league-image/<name>` for each.
4. `UPDATE private_leagues SET avatar_key = NULL, banner_key = NULL WHERE id = '...';`

Before deleting an account by hand, do steps 1–3 for the leagues it owns (`WHERE owner_id = '...'`): they go away together with the account, their files do not.

## Regular operations

- **View app logs**: `docker compose -f /opt/pckthscr/docker-compose.yml logs -f app-blue app-green`
- **View fetcher logs**: `journalctl -u fetcher.service -n 100 --no-pager`
- **Trigger fetcher now**: `sudo systemctl start fetcher.service`
- **List backups**: `ls -lh /opt/pckthscr/backups/`
- **Verify a backup**: `sudo /opt/pckthscr/restore-latest.sh --verify-only`
- **Restore from backup**: see [RESTORE.md](RESTORE.md)
- **Admin DB operation** (ban / promote user): `docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB -c "UPDATE users SET is_admin = true WHERE username = '...';"`
- **Lift a site ban**: the same with `UPDATE users SET is_banned = false WHERE username = '...';`. An account is also banned by itself after bans by 10 different league owners. Who gave them: `SELECT b.created_at, o.username, l.name FROM league_bans b JOIN users u ON u.id = b.user_id JOIN users o ON o.id = b.banned_by_id LEFT JOIN private_leagues l ON l.id = b.league_id WHERE u.username = '...';`. These strikes stay, so the next league ban blocks the account again; to clear them, delete the rows.

## Telegram channel leagues

A bot posts games and results into channels. `channel-posts.timer` runs the posts every 5 minutes. The feature is off until all four settings have a value.

- **View the log**: `journalctl -u channel-posts.service -n 100 --no-pager`. A run writes `[channels] sent …, refused …, unknown …, failed …` only when a post was due or a league failed, and `[channels] off` while the feature is off. A run with a failed league ends with exit code 1; the error is in the lines above.
- **Run the posts now**: `sudo systemctl start channel-posts.service`
- **Stop the posts**: `sudo systemctl stop channel-posts.timer`. The next deploy starts it again. To keep the feature off, delete `TELEGRAM_BOT_TOKEN` on GitHub and in `/opt/pckthscr/.env`, then `./release.sh`.
- **A deploy can cost one post**: a post is written down first and sent after that. If the deploy stops the old version exactly in between, the post is not sent and not tried again. The page of the league shows it as "не знаем, дошёл ли пост" ("we do not know if the post arrived"). This is rare, and a missed post is better than a duplicate.
- **After a rollback to an image without the script** (`dist/channelPosts/index.js`): `sudo systemctl disable --now channel-posts.timer`. Otherwise every run fails. The next deploy with the script enables it again.

### Settings

1. In @BotFather, create the bot (`/newbot`). It gives the token and the username.
2. In @BotFather, create a mini app for the bot (`/newapp`): address `https://<origin>/tg`, short name of your choice.
3. Make a webhook secret: a random string of `A-Z a-z 0-9 _ -`, for example `openssl rand -hex 32`.
4. Add the values on GitHub (`Settings → Secrets and variables → Actions`), then run the deploy workflow.

| Name | Where | Value |
|------|-------|-------|
| `TELEGRAM_BOT_TOKEN` | secret | `<token from BotFather>` |
| `TELEGRAM_WEBHOOK_SECRET` | secret | `<random string>` |
| `TELEGRAM_BOT_USERNAME` | variable | `<username without @>` |
| `TELEGRAM_APP_NAME` | variable | `<short name of the mini app>` |

A `TELEGRAM_BOT_TOKEN` of a removed sign-in can still be on GitHub or in `/opt/pckthscr/.env`. Replace it with the token of this bot. Alone it switches nothing on.

### Check and set the webhook

Run on the server, after the deploy:

```bash
cd /opt/pckthscr
# Does Telegram accept the token, and is it the bot of TELEGRAM_BOT_USERNAME?
docker compose exec -T "$(cat active)" node /app/dist/channelPosts/index.js --check
# Sends updates to https://<APP_ORIGIN>/api/telegram/webhook, then shows the state of the webhook.
docker compose exec -T "$(cat active)" node /app/dist/channelPosts/index.js --set-webhook
```

Set the webhook once, and again after a change of the token, the secret or the address.
