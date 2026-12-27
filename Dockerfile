# syntax=docker/dockerfile:1.7
# Image tags are literal (no ARG) so Dependabot can bump them.

# ──────────────────────────────────────────────────────────────────────────────
# 1. deps — install all bun deps (prod + dev), needed for build.
#    libc6-compat + openssl cover the Prisma schema engine on Alpine.
#    python3 + make + g++ cover argon2 in the rare case prebuilt binaries miss.
# ──────────────────────────────────────────────────────────────────────────────
FROM oven/bun:1-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl python3 make g++
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile

# ──────────────────────────────────────────────────────────────────────────────
# 2. builder — prisma generate + next build + script bundles.
# ──────────────────────────────────────────────────────────────────────────────
FROM oven/bun:1-alpine AS builder
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

# Prisma generate — produces .prisma/client and @prisma/client types.
RUN bunx prisma generate

# Lint and unit tests gate every build: the PR check and the production deploy.
# `next build` runs the type check but not the linter.
RUN bun run lint
RUN bun test

# Build Next.js (secrets forwarded via build args — only needed at compile time
# for iron-session password validation and NEXT_PUBLIC_* inlining).
# The key of the server actions stays the same in every build. Without it Next.js makes a new one,
# and the buttons of a page that was opened before a deploy stop working.
RUN --mount=type=secret,id=session_password \
    --mount=type=secret,id=session_cookie_name \
    --mount=type=secret,id=api_key \
    --mount=type=secret,id=server_actions_key \
    export SESSION_PASSWORD="$(cat /run/secrets/session_password)" && \
    export SESSION_COOKIE_NAME="$(cat /run/secrets/session_cookie_name)" && \
    export API_KEY="$(cat /run/secrets/api_key)" && \
    export NEXT_SERVER_ACTIONS_ENCRYPTION_KEY="$(cat /run/secrets/server_actions_key)" && \
    bun run build

# Bundle fetcher and channel posts, each to a single node-compatible .js file.
RUN bun run fetcher:build
RUN bun run channel-posts:build

# ──────────────────────────────────────────────────────────────────────────────
# 3. prisma-cli — everything `migrate deploy` needs at container start: the CLI with
#    its dependencies, its config, the schema and the migrations.
# ──────────────────────────────────────────────────────────────────────────────
FROM oven/bun:1-alpine AS prisma-cli
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json bun.lock ./
# Only `prisma` stays in package.json; bun.lock still decides the versions.
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun -e 'const p = require("./package.json"); await Bun.write("package.json", JSON.stringify({ dependencies: { prisma: p.devDependencies.prisma } }))' && \
    bun install
COPY prisma.config.ts ./
COPY prisma ./prisma

# ──────────────────────────────────────────────────────────────────────────────
# 4. runtime — minimal node image running Next.js server + carries the script bundles.
#    We keep node here (not bun) because we only `node server.js`; bun in runtime
#    would just bloat the image without benefit.
# ──────────────────────────────────────────────────────────────────────────────
FROM node:26-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache dumb-init curl libc6-compat openssl && \
    addgroup -S app && adduser -S -G app app

ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1

# Next.js standalone output — includes minimal runtime deps.
COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static
COPY --from=builder --chown=app:app /app/public ./public

# Prisma client: the bundled scripts load it from node_modules too, so it is copied whole.
COPY --from=builder --chown=app:app /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=app:app /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder --chown=app:app /app/node_modules/@prisma/client-runtime-utils ./node_modules/@prisma/client-runtime-utils

# Prisma CLI for `migrate deploy`. A CLI that cannot start must fail the build, not the site.
COPY --from=prisma-cli --chown=app:app /app ./prisma-cli
RUN cd prisma-cli && node node_modules/prisma/build/index.js version

# argon2 native binding + its runtime deps — NOT auto-traced by Next.js standalone.
# argon2 uses prebuilt binaries from its own `prebuilds/` dir, loaded via node-gyp-build;
# @phc/format is used for hash serialization. node-addon-api is build-time only (nested).
COPY --from=builder --chown=app:app /app/node_modules/argon2 ./node_modules/argon2
COPY --from=builder --chown=app:app /app/node_modules/node-gyp-build ./node_modules/node-gyp-build
COPY --from=builder --chown=app:app /app/node_modules/@phc ./node_modules/@phc

# Bundled scripts: esbuild inlines axios and its dependencies, so no node_modules are copied for it.
COPY --from=builder --chown=app:app /app/dist ./dist

COPY --from=builder --chown=app:app /app/package.json ./package.json

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD curl -fsS http://localhost:3000/api/health || exit 1

USER app
EXPOSE 3000
ENTRYPOINT ["dumb-init", "--"]
# Apply pending Prisma migrations, then start Next.js.
# If migrate fails, container exits — old container keeps serving.
CMD ["sh", "-c", "(cd prisma-cli && node node_modules/prisma/build/index.js migrate deploy) && node server.js"]
