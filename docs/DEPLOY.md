# Deploying Eara

The landing page is on Vercel. Everything else is one Railway project, `eara`, built from `Dockerfile.production`:

| Service | Start command | Address |
|---|---|---|
| `web` | `node apps/web/node_modules/next/dist/bin/next start apps/web` | `app.<domain>` |
| `api` | `node apps/api/dist/main.js` | `api.<domain>`, health check on `/health` |
| `worker` | `node apps/worker/dist/main.js` | none |
| `voice` | `node apps/voice/dist/main.js` | Railway's own, port 8790 |
| `migrate` | `node db/migrate/index.ts`, runs once and stops | none |
| `backup` | none: its own image, every night | none |
| `Postgres` | Railway's own, which includes pgvector | private |

Each service but `backup` sets `RAILWAY_DOCKERFILE_PATH=Dockerfile.production`. `.env.example` describes every setting.
Only `migrate` and `backup` have the database owner's address (`DATABASE_ADMIN_URL`). `web` calls the API over Railway's private network.

## A new version

```bash
railway up --service migrate   # first, and wait for "migrations up to date"
railway up --service api
railway up --service worker
railway up --service web
railway up --service voice     # cuts off any meeting Eara is in
```

Before it stops, `voice` takes up to 7 seconds to finish what Eara said it would do, like a message someone
said yes to. That needs a draining time of 10 seconds in its Railway settings.

`railway logs --service api` shows what a service says, and `railway redeploy --service api` restarts it.

## Inviting someone

Sign-up is closed to everyone but the invited. Eara writes to them:

```bash
railway run --service worker pnpm invite you@company.com
```

It needs `CLERK_SECRET_KEY` on `worker`. Owners invite their own team from the Team page.

## A new database

Run `migrate`, then give the two roles the app uses a password, once, as the owner:

```sql
ALTER ROLE app_user LOGIN PASSWORD '…';
ALTER ROLE memory_worker LOGIN PASSWORD '…';
```

They go in `DATABASE_URL` and `DATABASE_WORKER_URL`.

## Backups

The `backup` service copies the database to the private bucket `eara-backups` every night at 03:00 UTC, and
deletes copies older than `KEEP_DAYS`. `railway logs --service backup` shows the last one. Until it is
deleted, a copy still holds what people asked Eara to forget.

It is built from `docker/backup/Dockerfile` (`RAILWAY_DOCKERFILE_PATH`) and runs on a cron schedule. Its
settings are `DATABASE_ADMIN_URL`, `BUCKET`, `KEEP_DAYS`, and rclone's for the bucket
(`RCLONE_CONFIG_STORE_TYPE`, `_PROVIDER`, `_ENDPOINT`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY`,
`_NO_CHECK_BUCKET`).

To restore a copy, download it from the bucket, then into an empty Postgres 18
database with pgvector, as the owner:

```bash
psql "$NEW_DATABASE_URL" -c 'CREATE ROLE app_user' -c 'CREATE ROLE memory_worker'
pg_restore --no-owner --exit-on-error --dbname "$NEW_DATABASE_URL" eara-<date>.dump
```

Then give the two roles their passwords, as for a new database, and forget again what people asked
Eara to forget since that copy.

## Moving to another domain

1. Add the new domains in Railway (`web`, `api`) and Vercel, and create the DNS records they ask for.
2. Change the domain in Clerk and create its DNS records. This gives a new publishable key.
3. Railway: `APP_URL` on `web`, `api` and `worker`. `AUTH_ISSUER` and `AUTH_JWKS_URL` on `api`.
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` on `web`, which has to be built again.
4. Vercel: `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL`, then redeploy.
5. The addresses in Slack, GitHub, Google, Telegram and Resend: [CHANNELS.md](CHANNELS.md).
6. If Eara's email moves too: verify the domain in Resend, then change `EMAIL_ADDRESS` and `CONTACT_ADDRESS`.
