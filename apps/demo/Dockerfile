# The demo alone: only the packages it runs on, so a first start downloads little.
FROM node:24-slim

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0
RUN corepack enable
WORKDIR /eara

COPY . .
RUN pnpm install --prod --frozen-lockfile --ignore-scripts --filter "@eara/demo..."

# Node runs the TypeScript sources as they are.
CMD ["sh", "-c", "node db/migrate/index.ts > /dev/null && exec node --conditions=development apps/demo/src/main.ts"]
