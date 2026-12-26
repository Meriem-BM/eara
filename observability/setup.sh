#!/usr/bin/env sh
# Writes observability/.env with random secrets, once, and adds the project's keys to
# Eara's .env so the apps send traces there. Never overwrites a value already set.
set -eu
cd "$(dirname "$0")"
if [ -f .env ]; then
  echo "observability/.env exists; nothing written."
  exit 0
fi
hex() { openssl rand -hex "$1"; }
public="pk-lf-$(hex 16)"
secret="sk-lf-$(hex 24)"
umask 077
cat > .env <<ENV
POSTGRES_PASSWORD=$(hex 16)
CLICKHOUSE_PASSWORD=$(hex 16)
MINIO_ROOT_PASSWORD=$(hex 16)
REDIS_AUTH=$(hex 16)
SALT=$(hex 16)
ENCRYPTION_KEY=$(hex 32)
NEXTAUTH_SECRET=$(hex 32)
LANGFUSE_PUBLIC_KEY=$public
LANGFUSE_SECRET_KEY=$secret
LANGFUSE_LOGIN_EMAIL=admin@eara.local
LANGFUSE_LOGIN_PASSWORD=$(hex 12)
ENV
app=../.env
touch "$app"
for line in "LANGFUSE_BASE_URL=http://localhost:3030" \
  "LANGFUSE_CONTAINER_URL=http://host.docker.internal:3030" \
  "LANGFUSE_PUBLIC_KEY=$public" "LANGFUSE_SECRET_KEY=$secret"; do
  key="${line%%=*}"
  grep -q "^$key=." "$app" || { sed -i.bak "/^$key=\$/d" "$app" && rm -f "$app.bak"; echo "$line" >> "$app"; }
done
echo "Wrote observability/.env. Log in at http://localhost:3030 with LANGFUSE_LOGIN_EMAIL and LANGFUSE_LOGIN_PASSWORD from that file."
