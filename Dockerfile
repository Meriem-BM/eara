# One image for the API, the worker and the web app, for running Eara locally with
# `docker compose --profile app up`. Each service picks its command in docker-compose.yml.
# It runs the TypeScript sources, as `pnpm dev` does.
FROM node:24-slim

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /eara

# Dependencies first, so a code change doesn't reinstall them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/voice/package.json apps/voice/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/agent/package.json packages/agent/
COPY packages/channels/package.json packages/channels/
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/llm/package.json packages/llm/
COPY packages/memory/package.json packages/memory/
COPY packages/storage/package.json packages/storage/
COPY packages/telemetry/package.json packages/telemetry/
COPY db/package.json db/
COPY evals/package.json evals/
COPY tests/package.json tests/
RUN pnpm install --frozen-lockfile

COPY . .
ENTRYPOINT ["/eara/docker/entrypoint.sh"]
