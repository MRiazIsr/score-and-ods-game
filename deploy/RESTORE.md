# Postgres restore procedure

Prerequisites:

- Logged into the Hetzner VPS as root or user in `docker` group.
- Age private key at `/opt/pckthscr/.age-key`, permissions `600`.

## List available backups

```
ls -lh /opt/pckthscr/backups/
```

Up to 5 files named `pckthscr-YYYYMMDD-HHMMSS.dump.age`.

## Option A — verify latest backup (non-destructive)

```
sudo /opt/pckthscr/restore-latest.sh --verify-only
```

Restores the latest dump into a temp `pckthscr_restore` database, prints row counts of key tables, then drops the temp DB. Zero impact on production.

## Option B — restore latest into a separate DB (for inspection)

```
sudo /opt/pckthscr/restore-latest.sh
```

Same as Option A but keeps `pckthscr_restore` database alive. Inspect with:

```
docker compose -f /opt/pckthscr/docker-compose.yml exec postgres \
    psql -U "$POSTGRES_USER" -d pckthscr_restore
```

Drop it when done:

```
docker compose -f /opt/pckthscr/docker-compose.yml exec postgres \
    psql -U "$POSTGRES_USER" -c "DROP DATABASE pckthscr_restore;"
```

## Option C — restore a specific backup (manual, non-destructive)

```
source /opt/pckthscr/.env
BACKUP_FILE="pckthscr-20260424-030000.dump.age"   # pick from `ls` output

# Decrypt
age -d -i /opt/pckthscr/.age-key \
    -o /tmp/restore.dump "/opt/pckthscr/backups/${BACKUP_FILE}"

# Create temp DB and restore
docker compose -f /opt/pckthscr/docker-compose.yml exec -T postgres \
    psql -U "$POSTGRES_USER" -c "CREATE DATABASE pckthscr_restore;"
docker compose -f /opt/pckthscr/docker-compose.yml exec -T postgres \
    pg_restore -U "$POSTGRES_USER" -d pckthscr_restore < /tmp/restore.dump
```

Inspect, then drop when done.

## Option D — DESTRUCTIVE: replace production DB

Requires app downtime. Only use when the production DB is confirmed unusable.

```
source /opt/pckthscr/.env
BACKUP_FILE="pckthscr-20260424-030000.dump.age"

# 1. Stop app + timers to avoid new writes mid-restore.
docker compose -f /opt/pckthscr/docker-compose.yml stop app-blue app-green
sudo systemctl stop fetcher.timer channel-posts.timer

# 2. Decrypt.
age -d -i /opt/pckthscr/.age-key \
    -o /tmp/restore.dump "/opt/pckthscr/backups/${BACKUP_FILE}"

# 3. Recreate production DB.
docker compose -f /opt/pckthscr/docker-compose.yml exec -T postgres \
    psql -U "$POSTGRES_USER" -c "DROP DATABASE ${POSTGRES_DB};"
docker compose -f /opt/pckthscr/docker-compose.yml exec -T postgres \
    psql -U "$POSTGRES_USER" -c "CREATE DATABASE ${POSTGRES_DB};"

# 4. Restore dump.
docker compose -f /opt/pckthscr/docker-compose.yml exec -T postgres \
    pg_restore -U "$POSTGRES_USER" -d "${POSTGRES_DB}" < /tmp/restore.dump

# 5. Start app (applies any pending Prisma migrations on boot). Not channel-posts.timer yet, see below.
docker compose -f /opt/pckthscr/docker-compose.yml start "$(cat /opt/pckthscr/active)"
sudo systemctl start fetcher.timer

# 6. Smoke test.
curl -fsS "https://${CADDY_DOMAIN}/api/health"
```

Before starting `channel-posts.timer`, look at what was already posted. The database remembers each post, but not those newer than the backup: the bot would send them a second time. A deploy also starts the timer, so do not deploy before this.

1. List the leagues with a channel and the posts the database knows:

   ```sql
   SELECT l.id, l.name, l.chat_title, p.kind, p.day, p.part, p.sent_at
   FROM channel_leagues l LEFT JOIN channel_posts p ON p.league_id = l.id AND p.day > CURRENT_DATE - 7
   WHERE l.chat_id IS NOT NULL ORDER BY l.name, p.day, p.kind;
   ```

2. Compare with the channels. For each post that is in a channel but not in the list, add its row. `kind` is `GAMES` or `RESULTS`. `day` is the date of the games post in the time zone of the league, for its results too:

   ```sql
   INSERT INTO channel_posts (league_id, kind, day) VALUES ('...', 'GAMES', '2026-12-24');
   ```

   This row alone does not stop the button "Опубликовать сейчас" ("Post now"): the database does not know which games the post had, and the button sends them again. The bot also posts no results for them. So mark the games of the post too, or tell the admin of the league not to use the button for these games:

   ```sql
   SELECT g.id, h.short_name AS home, a.short_name AS away, g.starts_at
   FROM nhl_games g JOIN nhl_teams h ON h.id = g.home_team_id JOIN nhl_teams a ON a.id = g.away_team_id
   WHERE g.starts_at > now() - interval '7 days' AND g.starts_at < now() + interval '9 days' ORDER BY g.starts_at;

   INSERT INTO channel_league_games (league_id, game_id, day, posted_start)
   SELECT '...', id, '2026-12-24', starts_at FROM nhl_games WHERE id IN (...)
   ON CONFLICT (league_id, game_id) DO UPDATE SET day = EXCLUDED.day, posted_start = EXCLUDED.posted_start;
   ```

   With the games marked the bot posts their results, unless the `RESULTS` row is there too.
3. Start the timer: `sudo systemctl start channel-posts.timer`

## Self-test cron (weekly)

`backup.sh` runs daily. For periodic automated restore validation, add a Monday-only call:

```
# /etc/systemd/system/backup-verify.service
[Service]
Type=oneshot
EnvironmentFile=/opt/pckthscr/.env
ExecStart=/opt/pckthscr/restore-latest.sh --verify-only

# /etc/systemd/system/backup-verify.timer
[Timer]
OnCalendar=Mon 04:30 UTC
Persistent=true
Unit=backup-verify.service
```
