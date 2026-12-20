#!/bin/sh
# The .env URLs point at the database from your machine (127.0.0.1:54320); inside
# Compose it is the `postgres` service on 5432. Same users and passwords.
set -e
for name in DATABASE_URL DATABASE_WORKER_URL DATABASE_ADMIN_URL; do
  value=$(printenv "$name" || true)
  [ -n "$value" ] || continue
  value=$(printf '%s' "$value" | sed -E 's#@(127\.0\.0\.1|localhost):[0-9]+/#@postgres:5432/#')
  export "$name=$value"
done
# Langfuse runs in its own Compose project (observability/), reached through this machine.
if [ -n "${LANGFUSE_BASE_URL:-}" ]; then
  export LANGFUSE_BASE_URL=$(printf '%s' "$LANGFUSE_BASE_URL" | sed -E 's#//(127\.0\.0\.1|localhost)([:/]|$)#//host.docker.internal\2#')
fi
exec "$@"
