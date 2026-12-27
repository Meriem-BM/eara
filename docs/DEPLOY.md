# Deploying Eara

The landing page is on Vercel. Everything else is one Railway project, `eara`, built from `Dockerfile.production`:

| Service | Start command | Address |
|---|---|---|
| `web` | `node apps/web/node_modules/next/dist/bin/next start apps/web` | `app.<domain>` |
| `api` | `node apps/api/dist/main.js` | `api.<domain>`, health check on `/health` |
| `worker` | `node apps/worker/dist/main.js` | none |
| `migrate` | `node db/migrate/index.ts`, runs once and stops | none |
| `Postgres` | Railway's own, which includes pgvector | private |

Each service sets `RAILWAY_DOCKERFILE_PATH=Dockerfile.production`. `.env.example` describes every setting.
Only `migrate` has the database owner's address (`DATABASE_ADMIN_URL`). `web` calls the API over Railway's private network.

## A new version

```bash
railway up --service migrate   # first, and wait for "migrations up to date"
railway up --service api
railway up --service worker
railway up --service web
```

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

Railway only schedules backups on its Pro plan, so **there are none yet**. Set them up and try a restore
before anyone relies on Eara.

## Moving to another domain

1. Add the new domains in Railway (`web`, `api`) and Vercel, and create the DNS records they ask for.
2. Change the domain in Clerk and create its DNS records. This gives a new publishable key.
3. Railway: `APP_URL` on `web`, `api` and `worker`. `AUTH_ISSUER` and `AUTH_JWKS_URL` on `api`.
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` on `web`, which has to be built again.
4. Vercel: `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL`, then redeploy.
5. The addresses in Slack, GitHub, Google, Telegram and Resend: [CHANNELS.md](CHANNELS.md).
6. If Eara's email moves too: verify the domain in Resend, then change `EMAIL_ADDRESS` and `CONTACT_ADDRESS`.
