# syntax=docker/dockerfile:1

# ---- Build stage -----------------------------------------------------------
FROM oven/bun:1 AS build
WORKDIR /app

# Copy the monorepo and install all workspace dependencies.
COPY . .
RUN bun install --frozen-lockfile

# Build the Hono API. tsdown bundles @jamcas-boutique/* workspace packages
# into the ESM output, so only npm dependencies are needed at runtime.
RUN cd apps/server && bun run build

# ---- Runtime stage ---------------------------------------------------------
FROM oven/bun:1 AS runtime
WORKDIR /app

# Workspace manifests let Bun resolve the production dependency tree.
COPY package.json bun.lock bunfig.toml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/server/package.json apps/server/package.json
COPY packages/api/package.json packages/api/package.json
COPY packages/auth/package.json packages/auth/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/ui/package.json packages/ui/package.json
RUN bun install --frozen-lockfile --production --ignore-scripts

# varlock/auto-load validates process env against the schema at runtime,
# so the schema must exist in the image (Fly provides the values as env vars).
COPY apps/server/.env.schema ./apps/server/.env.schema

COPY --from=build /app/apps/server/dist ./apps/server/dist

WORKDIR /app/apps/server
EXPOSE 3000
CMD ["bun", "run", "dist/index.mjs"]
