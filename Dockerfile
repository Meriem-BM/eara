# One image for the API, the worker and the web app, for running Eara locally with
# `docker compose --profile app up`. Each service picks its command in docker-compose.yml.
# It runs the TypeScript sources, as `pnpm dev` does.
FROM node:24-slim

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /eara

# Download from the lockfile alone, so a code change doesn't download again. Packages are
# linked once the sources are in: a list of their package.json files here would go stale,
# and pnpm skips a package it can't see without failing.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

COPY . .
RUN pnpm install --offline --frozen-lockfile
ENTRYPOINT ["/eara/docker/entrypoint.sh"]
