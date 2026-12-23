# Move pickthescore.app to its own server: plan

**Goal:** the game runs on a server without the VPN. The VPN stays alone on the old one.
Server addresses are left out: the repository is public.
Players keep their accounts, picks and open sessions.

**Approach:** first a full rehearsal on the new server while the old one serves players.
Then a short stop, a fresh copy of the database, and a change of two DNS records.
The first move keeps the current scheme (Cloudflare → HTTP 8080), so only the address changes
and a rollback is one step. HTTPS up to the server comes later, as a separate step.

**Status (2026-12-22, 22:00 UTC):** steps 1 to 4 are done, except the owner's own check (step 4, point 4).
The site was down for about 90 seconds (21:52 to 21:54 UTC). 14 tables were equal by row count and content.
The first deploy, the fetcher (`0 failed`) and a verified backup passed on the new server.
The old server keeps the stopped app and its database until 2026-12-29.

**Update (2026-12-23, 13:30 UTC):** step 5 is done, without downtime. Step 6 waits for a separate "yes".

Rehearsal result: dump 0.8 s, restore 1.5 s, 10 tables equal the backup, all 6 migrations applied,
pages answer, no errors in the log, `--verify-only` passes. The containers and the rehearsal database are removed.
The Origin Rule names only `pickthescore.app` and `www`, so the `move-test` record was skipped and
the path through Cloudflare is first tested in step 3. SSL mode is Flexible.

## Facts (checked 2026-12-22, read only)

| | Old server | New server |
|---|---|---|
| Machine | 2 CPU, 3.8 GB RAM | 2 CPU, 3.8 GB RAM, 2.9 GB available, no swap |
| Disk | 20 GB free | 29 GB free |
| Docker | 28.3 | none; Ubuntu offers `docker.io` 29.1 and `docker-compose-v2` 2.40 |
| Ports | 8080 for the game, Cloudflare addresses only | 22, 80, 443 open; 3000 and 8080 unused |
| Neighbours | VPN | three small sites behind Caddy |

- The game uses about 90 MB of RAM now; its limit is 768 MB. The database is about 40 MB, a dump about 1 MB.
- Both servers are x86_64, so the same image runs on both.
- The new server reaches football-data.org, The Odds API, Resend, Google and ghcr.io.
- The new server waits for a reboot after system updates.
- Caddy on the new server starts from `Caddyfile.all`. The news deploy rewrites only `Caddyfile`, so it does not remove other sites.

## Rules

- No step on a server, in Cloudflare or in GitHub secrets before the owner approves this plan.
- Secret values are never printed. Files with secrets go from server to server through a pipe.
- The fetcher runs on one server at a time: both use the same API keys and their limits.
- From step 3 until the end of step 4 nobody merges to `main`: a merge deploys to whatever `HETZNER_HOST` names.
- VPN files, ports and services are not touched.

## Step 1. Prepare the new server (players notice nothing)

1. Reboot it. The three neighbour sites are down for about a minute. Check that they answer again (401 without a password).
2. Install `docker.io`, `docker-compose-v2` and `age` from the Ubuntu repository. Check the neighbour sites again: Docker changes firewall rules.
3. Create `/opt/pckthscr` with `volumes/postgres-data` and `backups`, closed to other users.
4. Copy from the old server through a pipe: `.env` without `TELEGRAM_BOT_TOKEN`, `.age-key`, `backups/`, and the files of `deploy/`. Compare the names of the settings, not the values.
5. Add the public half of the GitHub deploy key to `authorized_keys`.
6. Open port 8080 in `ufw` for Cloudflare addresses only, from the list at cloudflare.com/ips.
7. Add the site to Caddy the way the neighbours did it, without editing their files:
   - `/etc/caddy/pickthescore.caddy`: the `:8080` block from the old server;
   - `/etc/caddy/Caddyfile.host`: imports `Caddyfile.all` and `pickthescore.caddy`;
   - `/etc/systemd/system/caddy.service.d/zzz-pickthescore.conf`: starts and reloads Caddy with `Caddyfile.host`.

   Create the log folder rights Caddy needs for the game's access log. Run `caddy validate`, then reload, then check the neighbour sites.

## Step 2. Rehearsal (players notice nothing)

1. Copy the running image from the old server (`docker save | docker load`). Do not install the timers.
2. Start Postgres, restore the latest backup, start the app.
3. Pass when: `/api/health`, `/login`, `/signup`, `/terms` answer 200 through `127.0.0.1:8080` with the game's host name; the row counts of all tables equal the backup; the migration status is clean; the app log has no errors.
4. In Cloudflare read the Origin Rule and the SSL mode. If the rule names exact hosts, skip the rest of this point: the path is then first tested in step 3. Otherwise add a temporary proxied record `move-test` → the new server and open it. Pass when Caddy on the new server answers "Not Found" (the name is not in its list, but the path through Cloudflare and the firewall works). Delete the record.
5. Measure how long the dump and restore take. Stop the app and clear the rehearsal database.

## Step 3. The move (up to 5 minutes without the site)

Time: a morning with no match in the next three hours. The owner says "go" right before it.

1. Check that no deploy is running. Copy the current image (5 to 10 minutes, the site works) and set the same `IMAGE_TAG` in the new `.env`: a deploy after the rehearsal changed it.
2. Old server: disable `fetcher.timer` and `backup.timer`, wait for a running fetch to end, stop the app. Postgres stays up.
3. Dump the old database and restore it on the new server with `--exit-on-error`. Compare the row counts of all tables. A difference stops the move: start the old app again.
4. New server: start the app, wait for a healthy status.
5. Cloudflare: change the A records of `pickthescore.app` and `www` to the new server. Both stay proxied. Mail records are not touched.
6. Pass when the site answers 200 from outside and the request is in the new server's Caddy log. The old app is stopped, so it cannot answer by mistake.

## Step 4. Deploys and timers

1. Set the GitHub secret `HETZNER_HOST` to the new address.
2. Run the deploy workflow by hand. It installs and starts the timers on the new server.
3. Pass when: the deploy is green; the fetcher ends with `0 failed`; a manual backup passes `restore-latest.sh --verify-only`.
4. The owner checks: the old session still works, sign-in with a password and with Google, a pick is saved, a recovery mail arrives.
5. Allow merges again. Update `deploy/README.md`, `deploy/CHECKLIST.md` and the comment in `deploy/docker-compose.yml` in one pull request.

## Rollback

- **Nobody has played on the new server yet:** stop the new app, return the two A records, start the old app and its timers. About a minute.
- **There are new picks:** stop the new app and its timers, dump the new database, restore it on the old server, then the same steps. The old server must first get the image version of the new one.
- In both cases return `HETZNER_HOST` if it was already changed.

The old copy stays for 7 days, with the app stopped and the timers off.

## Step 5. HTTPS up to the server (done 2026-12-23)

Before this step Cloudflare talked to the server over plain HTTP. The switch went in this order, so the site never stopped:
the game's site answered on 443, 80 and 8080 at once; the Origin Rule was disabled (traffic moved to 80);
the mode became "Full (strict)" (traffic moved to 443); then the sites on 80 and 8080 and the 8080 firewall rules were removed.
The Origin Rule is disabled, not deleted.

1. Create a Cloudflare Origin certificate and put it on the server. The private key does not go to git or to the chat.
2. Add the site on 443 with this certificate. Port 443 is open to everyone because of the neighbours, so this site must refuse addresses outside Cloudflare. Otherwise anyone can fake `CF-Connecting-IP` and avoid the sign-in limit.
3. Cloudflare: SSL mode "Full (strict)" and remove the Origin Rule for 8080, one right after the other. First check that no other name in the zone depends on the current mode.
4. Pass when the site answers and a direct request to the server's address is refused. Then close 8080.

## Step 6. Clean the old server (after 7 days, separate "yes")

1. Take a last encrypted dump and keep it on the new server.
2. Remove the containers, the image, `/opt/pckthscr`, the timers, the 8080 firewall rules and the game's block in Caddy. Show the exact Caddy change to the owner first: the VPN uses the same Caddy.
3. Pass when the VPN works as before.

## Not in this plan

- Access from Russia: providers there also cut connections to Hetzner. It needs its own solution.
- Copies of backups outside the server. Until that exists, a lost server means lost data, as today.
