# Pick The Score — Hetzner VPS Deployment

Single Hetzner VPS hosting: Postgres + Next.js (via ghcr.io image) + systemd-timer fetcher + systemd-timer backup. The server is shared with other small sites; its address is not written here because the repository is public. The system-level Caddy on the host (`/etc/caddy/pickthescore.caddy`) serves the app over HTTPS on port 443, behind Cloudflare.

For the step-by-step go-live checklist, see [CHECKLIST.md](CHECKLIST.md).

## Layout on VPS

```
/opt/pckthscr/
├── docker-compose.yml        # deployed by CI (scp from deploy/docker-compose.yml)
├── .env                      # secrets, 600 perms, NOT in git
├── .age-key                  # age private key, 600 perms, NOT in git
├── volumes/
│   └── postgres-data/        # bind-mount volume (don't delete)
├── backups/                  # rolling 5 age-encrypted pg_dump files
├── fetcher.service           # systemd unit (deployed by CI)
├── fetcher.timer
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
4. `/etc/caddy/pickthescore.caddy` holds the site for `pickthescore.app` and `www` on 443 (→ `127.0.0.1:3000`). `/etc/caddy/Caddyfile.host` imports it next to the neighbours' `Caddyfile.all`, and `caddy.service.d/zzz-pickthescore.conf` starts Caddy with that file. The neighbours' files are not edited.
5. Port 443 is open to everyone because of the neighbours, so the game's site itself drops every connection that does not come from Cloudflare (`remote_ip` in `pickthescore.caddy`). When [Cloudflare changes its ranges](https://www.cloudflare.com/ips/), update that list and run `systemctl reload caddy`; visitors from a missing range get error 520.
6. Cloudflare: domain proxied (orange cloud), SSL mode = Full (strict), no active Origin Rules. The Origin certificate and its private key are in `/etc/caddy/pickthescore-tls/` (`root:caddy`, 640); the certificate is valid until 2041-12-19. The key was made on the server and has no copy: if it is lost, create a new key and certificate.

Subsequent deploys are fully automatic via GitHub Actions.

## Pictures of private leagues (once)

1. Hetzner Console → the project → Object Storage → Create Bucket: location **Nuremberg (nbg1)**, visibility **private**. The name must be unique across all of Hetzner. Object Storage is paid.
2. The same project → Security → S3 Credentials → Generate credentials. The secret key is shown only once. The pair opens every bucket of the project, so a project of its own is the safest.
3. GitHub → Settings → Secrets and variables → Actions: secrets `HETZNER_OBJECT_STORAGE_ACCESS_KEY` and `HETZNER_OBJECT_STORAGE_SECRET_KEY`, variable `HETZNER_OBJECT_STORAGE_BUCKET_AVATARS` with the name of the bucket.
4. Run the deploy workflow again. "Pictures" appears in "Manage the league". For another location set `HETZNER_OBJECT_STORAGE_ENDPOINT` and `HETZNER_OBJECT_STORAGE_REGION` in `/opt/pckthscr/.env`.

Removing an offensive picture. The file has its own address, so clearing the columns alone does not hide it:

1. `SELECT avatar_key, banner_key FROM private_leagues WHERE id = '...';`
2. Hetzner Console → the bucket → delete the files with these names.
3. Cloudflare → Caching → Purge → `https://pickthescore.app/league-image/<name>` for each.
4. `UPDATE private_leagues SET avatar_key = NULL, banner_key = NULL WHERE id = '...';`

Before deleting an account by hand, do steps 1–3 for the leagues it owns (`WHERE owner_id = '...'`): they go away together with the account, their files do not.

## Regular operations

- **View app logs**: `docker compose -f /opt/pckthscr/docker-compose.yml logs -f app`
- **View fetcher logs**: `journalctl -u fetcher.service -n 100 --no-pager`
- **Trigger fetcher now**: `sudo systemctl start fetcher.service`
- **List backups**: `ls -lh /opt/pckthscr/backups/`
- **Verify a backup**: `sudo /opt/pckthscr/restore-latest.sh --verify-only`
- **Restore from backup**: see [RESTORE.md](RESTORE.md)
- **Admin DB operation** (ban / promote user): `docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB -c "UPDATE users SET is_admin = true WHERE username = '...';"`
