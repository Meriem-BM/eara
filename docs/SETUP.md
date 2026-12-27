# Running Eara locally

The smallest setup: the web app, the API, the worker and Postgres. It needs a free Clerk account
and an OpenAI or Vercel AI Gateway key, whose calls are paid. No channel is needed to start.

You also need Docker, Node 24.15 or later, and pnpm (`corepack enable` gets the pinned version).

## 1. Fill in the settings

```bash
cp .env.example .env
```

`.env.example` explains every setting. Only two groups need filling in:

- **Sign-in:** the Clerk values, from the next step.
- **Models:** your Vercel AI Gateway key, your OpenAI key, or both, and a model for each task. The
  gateway needs credit bought there: the free credit doesn't allow zero data retention.

Leave the rest as it is. An empty value means that feature is off.

## 2. Set up Clerk

Once per Clerk account, in its dashboard:

1. Add a JWT template named `eara` (the web app's `CLERK_JWT_TEMPLATE`), with a 60-second lifetime and these claims:

   ```json
   {
     "aud": "eara-api",
     "email": "{{user.primary_email_address}}",
     "email_verified": "{{user.email_verified}}"
   }
   ```
2. Copy the publishable and secret keys to `.env`, and set `AUTH_ISSUER` to the Frontend API URL, `AUTH_JWKS_URL` to that URL plus `/.well-known/jwks.json`, and `AUTH_AUDIENCE` to `eara-api`.

## 3. Start it

```bash
docker compose up -d     # Postgres
pnpm install
pnpm db:migrate
```

Then, each in its own terminal:

```bash
pnpm dev                 # the API, on :8787
pnpm worker              # turns conversations into memory, sends replies
pnpm web                 # the web app, on :3000
```

An app that won't start names the settings that are missing or invalid.

Or run all of it in Docker, with the same `.env`:

```bash
docker compose --profile app up --build
```

Migrations run first. `WEB_PORT` and `API_PORT` in `.env` move the web app and the API.

## 4. Put Eara on your team

Open http://localhost:3000, sign up and answer the questions. The last step is adding Eara to a
meeting or saying hi in a channel. None is set up yet, so you land on the home page.

## 5. Talk to it

The web app has no page for asking questions; that happens in a channel. **Discord** is the easiest
to try locally, because it needs no public address: see [CHANNELS.md](CHANNELS.md#discord).

Write to it as you would to a colleague. It remembers what you tell it in a private chat, and
answers when you ask it something.

## Optional

- **Test data:** `pnpm db:seed` adds Fernway, a made-up company. It has people but no memories, and
  your own sign-in isn't a member of it.
- **Traces:** `pnpm observe:setup`, then `pnpm observe:up`, shows every agent run and model call at
  http://localhost:3030. `pnpm observe:dashboard` adds the "Eara" dashboard: cost, speed, memory and
  answers. When the app runs in Docker, set `LANGFUSE_CONTAINER_URL` too (see `.env.example`).
- **Live meetings:** `pnpm voice`, once the meeting settings are in place.

Before changing code, read [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md) and [AGENTS.md](../AGENTS.md).
