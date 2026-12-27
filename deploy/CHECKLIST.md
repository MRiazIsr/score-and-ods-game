# Pick The Score — Go-Live Checklist

Пошаговая инструкция для первого деплоя на Hetzner VPS.

**Архитектура:** Cloudflare → HTTPS → VPS:443 (Caddy) → `127.0.0.1:3001` или `3002` (Next.js Docker, blue-green). Порты 80 и 443 на сервере общие с соседними сайтами в том же Caddy. Адрес сервера в репозиторий не пишем: он публичный.

## 1. GitHub Secrets

В `Settings → Secrets and variables → Actions`:

| Secret | Значение |
|---|---|
| `HETZNER_HOST` | IP или hostname VPS (например `203.0.113.10`) |
| `HETZNER_USER` | SSH-user (например `root`) |
| `HETZNER_SSH_KEY` | Приватный SSH-ключ (полный текст) |
| `SESSION_PASSWORD` | уже был |
| `SESSION_COOKIE_NAME` | уже был |
| `API_KEY` | football-data.org, уже был |

Удалить старые AWS-секреты после переезда:
- `AWS_ROLE_ARN`
- `LIGHTSAIL_AWS_ACCESS_KEY_ID`
- `LIGHTSAIL_AWS_SECRET_ACCESS_KEY`

## 2. Cloudflare

1. Зарегать домен `pickthescore.app` в Cloudflare (бесплатный тариф).
2. В регистраторе поменять nameservers на Cloudflare-овские (Cloudflare показывает какие).
3. После активации — в DNS:
   - `A pickthescore.app → <IP сервера>` (orange cloud **ON**)
   - `A www.pickthescore.app → <IP сервера>` (orange cloud **ON**)
4. SSL/TLS → Overview → encryption mode: **Full (strict)**. Сначала поставить на сервер сертификат из пункта 5, иначе сайт ответит ошибкой 526.
5. SSL/TLS → **Origin Server** → Create Certificate → «Use my private key and CSR»:
   - ключ и CSR создать на сервере, ключ с сервера не копировать;
   - сертификат и ключ положить в `/etc/caddy/pickthescore-tls/` (`root:caddy`, права 640).
6. Rules → **Page Rules** (опционально, чтоб www редиректил на apex):
   - URL: `www.pickthescore.app/*`
   - Forwarding URL: 301 → `https://pickthescore.app/$1`

## 3. VPS — уже настроено скриптом (пропустить)

Этот раздел выполнен ранее:
- ✅ `/opt/pckthscr/{volumes/postgres-data,backups,fetcher}`
- ✅ `/opt/pckthscr/.age-key` + `BACKUP_AGE_PUBLIC_KEY` в `.env`
- ✅ `/opt/pckthscr/.env` с секретами, правами 600
- ✅ Caddy: сайт игры в `/etc/caddy/pickthescore.caddy` (`:443` → адрес из `/etc/caddy/pickthescore-upstream`), подключён через `/etc/caddy/Caddyfile.host` и `caddy.service.d/zzz-pickthescore.conf`; файлы соседних сайтов не трогаем
- ✅ Сайт игры в Caddy принимает только адреса Cloudflare, остальные соединения обрывает

## 4. DNS

`pickthescore.app` должен резолвиться на Cloudflare (после шага 2, когда NS переключатся):

```bash
dig +short pickthescore.app
# Ответ: 104.x.x.x или 172.x.x.x (Cloudflare IP), а не IP сервера
```

Если видишь прямой IP VPS — значит orange cloud выключен или nameservers ещё не обновились.

## 5. Первый деплой

Просто `git push origin main` — GitHub Actions:
1. Соберёт Docker image, пушнёт в `ghcr.io/mriazisr/score-and-ods-game:SHA`
2. SSH в VPS, `docker login ghcr.io` через GITHUB_TOKEN
3. Скопирует compose/systemd-units в `/opt/pckthscr/`
4. `docker compose up -d postgres`, затем `release.sh`: запустит новую версию на свободном месте
5. App применит миграции Prisma (`prisma migrate deploy`) на старте контейнера
6. `release.sh` дождётся ответа, переключит Caddy и остановит старую версию
7. `systemctl enable --now fetcher.timer backup.timer channel-posts.timer`

Если упало — логи в GitHub Actions UI.

## 6. Проверка после деплоя

```bash
# SSH на VPS
cd /opt/pckthscr

# Контейнеры работают
docker compose ps          # postgres + app-blue или app-green → healthy

# App отвечает на loopback
docker compose exec -T "$(cat active)" curl -fsS http://localhost:3000/api/health

# Миграции применены
docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB -c "\dt"
# Должно быть 10 таблиц включая _prisma_migrations

# Caddy обрывает запросы мимо Cloudflare (ожидаемо: ошибка curl, а не ответ сайта)
curl -k --resolve pickthescore.app:443:127.0.0.1 https://pickthescore.app/api/health

# Systemd timers активны
systemctl list-timers fetcher.timer backup.timer channel-posts.timer

# Запустить первый фетчер вручную
sudo systemctl start fetcher.service
journalctl -u fetcher.service --since "5 min ago" --no-pager

# Проверить что данные загрузились
docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB -c \
  "SELECT COUNT(*) FROM matches, competitions, teams;"
```

После того как Cloudflare поднимется, снаружи:

```bash
curl -fsS https://pickthescore.app/api/health
# Ожидаемо: {"status":"healthy","timestamp":"...","version":"1.0.0"}
```

## 7. Decommission AWS

**Только после** стабильной работы Hetzner (несколько дней, бэкапы проверены):

1. AWS Console → DynamoDB → удалить `SoccerGameData`
2. AWS Console → Lambda → удалить `matchFetcher`
3. AWS Console → EventBridge → удалить schedule
4. AWS Console → Lightsail → удалить `score-game`
5. AWS Console → IAM → удалить OIDC provider + role
6. GitHub Secrets → удалить AWS-секреты (см. шаг 1)

---

## Notes

- **Object Storage (S3) — отложено.** Пока бэкапы лежат локально в `/opt/pckthscr/backups/` (5 rolling, age-encrypted, 38 GB диска хватит надолго). Когда понадобится off-site хранение — расширить `backup.sh` через rclone.
- **Avatars** — колонка `users.profile_image` есть, но upload-endpoint пока не сделан. Когда добавим — аватарки тоже могут жить на локальном диске (или в S3 позже).
- **Origin IP защищён**: сайт игры в Caddy пропускает только Cloudflare IP-диапазоны, прямой запрос на `<IP сервера>:443` обрывается.
