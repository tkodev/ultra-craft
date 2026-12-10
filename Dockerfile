# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate

FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bridge/package.json apps/bridge/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/api/package.json packages/api/
COPY packages/auth/package.json packages/auth/
COPY packages/corebar/package.json packages/corebar/
COPY packages/metrics/package.json packages/metrics/
COPY packages/database/package.json packages/database/
COPY packages/query/package.json packages/query/
COPY packages/typescript-config/package.json packages/typescript-config/
COPY packages/ui/package.json packages/ui/

FROM manifests AS web-build
RUN --mount=type=cache,id=ultra-craft-pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY apps/web apps/web/
COPY packages packages/
RUN pnpm --filter @ultra-craft/web build

FROM manifests AS production
RUN --mount=type=cache,id=ultra-craft-pnpm,target=/pnpm/store pnpm install --prod --frozen-lockfile
ENV NODE_ENV=production
ENV ULTRA_CRAFT_MODE=docker
COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/ultra-craft

FROM production AS server
COPY packages/corebar/src packages/corebar/src/
COPY packages/metrics/src packages/metrics/src/
COPY packages/auth/src packages/auth/src/
COPY packages/database/src packages/database/src/
COPY packages/database/drizzle packages/database/drizzle/
COPY apps/server/src apps/server/src/
RUN install -d -m 0700 -o node -g node /app/data
USER node
EXPOSE 3141
ENTRYPOINT ["/usr/local/bin/ultra-craft", "server"]

FROM production AS web
COPY --from=web-build --chown=node:node /app/apps/web/.next apps/web/.next/
COPY --from=web-build /app/apps/web/next.config.ts apps/web/
COPY --from=web-build /app/apps/web/public apps/web/public/
USER node
EXPOSE 3140
ENTRYPOINT ["/usr/local/bin/ultra-craft", "web"]
