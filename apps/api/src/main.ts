import { createDatabase, pingDatabase } from '@eara/storage';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { readApiEnv } from './env.ts';

// Composition root: the only place adapters are built and wired together.
const env = readApiEnv(process.env);
const db = createDatabase(env.DATABASE_URL);
const app = createApp({ pingDatabase: () => pingDatabase(db) });

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(JSON.stringify({ level: 'info', msg: 'api listening', port: info.port }));
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    void db.destroy();
  });
}
