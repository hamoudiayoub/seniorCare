# syntax=docker/dockerfile:1.7
# One image, three roles (APP_ROLE=api | worker, and the migration Job). Build from the repo root:
#   docker build -f apps/api/Dockerfile -t seniorcare-api .
#
# The Node release must bundle tzdata >= 2026c (Morocco returned to GMT on 2026-09-20, ADR-0009);
# the build fails otherwise. Dependabot keeps this tag current.
ARG NODE_IMAGE=node:24.23-alpine

# ---- Build: compile the shared package and the API ---------------------------------------------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
# The mobile manifest is needed for npm to read the lockfile; its dependencies are not installed.
COPY apps/mobile/package.json apps/mobile/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund -w @seniorcare/shared -w @seniorcare/api --include-workspace-root
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @seniorcare/shared && npm run build -w @seniorcare/api

# ---- Production dependencies only --------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/mobile/package.json apps/mobile/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund -w @seniorcare/shared -w @seniorcare/api

# ---- Runtime -----------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
RUN apk add --no-cache tini
ENV NODE_ENV=production \
    NODE_OPTIONS=--enable-source-maps
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/drizzle ./apps/api/drizzle

# Refuse to ship a runtime whose time-zone rules are outdated: reminders would ring at the wrong hour.
RUN node -e "const p = require('@seniorcare/shared').tzdataProblems(); if (p.length) { console.error('Outdated tzdata (' + process.versions.tz + ')', p); process.exit(1); }"

USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
