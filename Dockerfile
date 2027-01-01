# One image for the API with its dashboard, the agent and the migrations. compose.yaml says which one a container runs.
FROM node:24.24.0-slim AS source
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"
COPY apps/api/package.json apps/api/
COPY apps/voice/package.json apps/voice/
COPY apps/web/package.json apps/web/

FROM source AS packages
RUN --mount=type=cache,target=/var/cache/pnpm \
  pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --prod --filter api --filter voice

FROM source AS dashboard
RUN --mount=type=cache,target=/var/cache/pnpm \
  pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --filter web
COPY apps apps
RUN pnpm build

FROM node:24.24.0-slim
LABEL org.opencontainers.image.source=https://github.com/PrabhatMattoo/DeskRoute
# LiveKit's native code reads the system's certificates, which this base leaves out.
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=packages /app ./
COPY apps/api apps/api
COPY apps/voice apps/voice
COPY --from=dashboard /app/apps/web/dist apps/web/dist
# What install.sh puts on the server, so that these always belong to this version.
COPY compose.yaml compose.local.yaml .env.example scripts/prepare-env.sh ./
# The command an owner runs who can't sign in any more.
RUN ln -s /app/apps/api/src/reset-password.ts /usr/local/bin/reset-password
USER node
