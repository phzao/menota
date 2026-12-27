# syntax=docker/dockerfile:1
# Build context: repository root (see compose.yaml).

ARG NODE_IMAGE=node:26.15.1-bookworm-slim
ARG POSTGRES_CLIENT_MAJOR=16

FROM ${NODE_IMAGE} AS pnpm
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global --no-audit --no-fund "$(node -p 'require("./package.json").packageManager')"
COPY apps/api/package.json apps/api/

FROM pnpm AS build
RUN pnpm install --frozen-lockfile --filter @nfse/api...
COPY apps/api apps/api
RUN pnpm --filter @nfse/api build

FROM pnpm AS production-dependencies
RUN pnpm install --frozen-lockfile --prod --filter @nfse/api...

FROM ${NODE_IMAGE} AS runtime
ARG POSTGRES_CLIENT_MAJOR
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl openssl libxml2-utils \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
    > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client-${POSTGRES_CLIENT_MAJOR} \
  && apt-get purge -y curl \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
  ME_NOTA_MODE=local \
  API_HOST=0.0.0.0 \
  API_PORT=3001

WORKDIR /app/apps/api
COPY --from=production-dependencies /repo/node_modules /app/node_modules
COPY --from=production-dependencies /repo/apps/api/node_modules /app/apps/api/node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY apps/api/package.json ./
COPY apps/api/drizzle ./drizzle
COPY apps/api/certs ./certs
COPY schemas /app/schemas

RUN install -d -o node -g node -m 700 \
    /var/lib/me-nota/secrets /var/lib/me-nota/backups /var/lib/me-nota/panel

USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/v1/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]
