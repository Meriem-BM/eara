#!/bin/sh
# One copy of the database, then the copies older than KEEP_DAYS go. Any failure stops here,
# so old copies are only deleted once a new one is safe.
set -eu

name="eara-$(date -u +%Y-%m-%dT%H-%M).dump"
file="/tmp/$name"

pg_dump --format=custom --file="$file" "$DATABASE_ADMIN_URL"
pg_restore --list "$file" > /tmp/contents
grep -q 'TABLE DATA public workspaces' /tmp/contents

rclone copyto "$file" "store:$BUCKET/$name"
rclone check --one-way --include "$name" /tmp "store:$BUCKET"
rclone delete --min-age "${KEEP_DAYS}d" "store:$BUCKET"

echo "saved $name ($(wc -c < "$file") bytes), $(rclone lsf "store:$BUCKET" | wc -l) kept"
