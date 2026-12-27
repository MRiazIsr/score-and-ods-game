# Blue-green deploy — design

**Date:** 2026-12-27
**Status:** Approved by the owner on 2026-12-27.

## Intent

A deploy replaced the only app container. The site gave 502 for some seconds (10 errors in 3.2 seconds on 2026-12-27 at 10:24 UTC),
and a version that did not start took the site down. A deploy must not be visible to players, and a broken version must never get them.

## Approaches

1. **Chosen: a script starts the new version on the free place, checks it and switches Caddy.** Costs a reload of the Caddy that the neighbours share.
2. Caddy knows both places and picks the one that answers. No reload, but the new version gets players before the check,
   and both versions can serve at once. `tableCache.ts` and `rateLimit.ts` keep data in memory and expect one process.

## Behavior

How it works, how to roll back and the rules for migrations: `deploy/README.md`, "Releases and rollback (blue-green)".

- The record of the live place is `/etc/caddy/pickthescore-upstream`. The file `active` repeats it as a service name for the timers.
- The check asks `/api/health` and `/api/auth/check-availability`. The second one reads the database.
- `deploy/release.test.sh` checks the order of the steps in every pull request.

## First release (once, by hand)

1. On the server: create `/etc/caddy/pickthescore-upstream` with `to 127.0.0.1:3000`, import it in the `reverse_proxy` block of `pickthescore.caddy`, validate, reload.
2. Merge. The first deploy starts `app-blue`, because port 3000 is neither place.
3. Remove the old container `pckthscr-app`: it is no longer in `docker-compose.yml`.

## Limits that stay

- A script of a timer that runs in the old container at the moment it stops is cut off, as before.
- A new `postgres:16-alpine` image still restarts the database for some seconds during a deploy.
- Old images are not deleted from the server.
