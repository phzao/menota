# syntax=docker/dockerfile:1
# Build context: repository root (see compose.yaml).

ARG NODE_IMAGE=node:26.15.1-bookworm-slim

FROM ${NODE_IMAGE} AS pnpm
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global --no-audit --no-fund "$(node -p 'require("./package.json").packageManager')"
COPY apps/manager/package.json apps/manager/

FROM pnpm AS build
RUN pnpm install --frozen-lockfile --filter @nfse/manager...
COPY apps/manager apps/manager
RUN pnpm --filter @nfse/manager build

FROM pnpm AS production-dependencies
RUN pnpm install --frozen-lockfile --prod --filter @nfse/manager...

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  HOSTNAME=0.0.0.0 \
  PORT=3000
WORKDIR /app/apps/manager
COPY --from=production-dependencies /repo/node_modules /app/node_modules
COPY --from=production-dependencies /repo/apps/manager/node_modules ./node_modules
COPY --from=build /repo/apps/manager/.next ./.next
COPY --from=build /repo/apps/manager/package.json /repo/apps/manager/next.config.mjs ./
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
