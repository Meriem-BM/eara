import { readDbEnv } from '../common/env.ts';
import { withOwner } from '../common/owner.ts';
import { migrateDbos } from './dbos.ts';
import { grantDevLogins } from './logins.ts';
import { migrateDatabase } from './migrator.ts';

// `pnpm db:migrate [down]`: applies the migrations, or reverts the last one.

const env = readDbEnv();
const direction = process.argv[2] === 'down' ? 'down' : 'latest';

await withOwner(env.DATABASE_ADMIN_URL, async (db) => {
  const { error, results } = await migrateDatabase(db, direction);

  for (const result of results ?? []) {
    const done = result.direction === 'Up' ? 'applied' : 'reverted';
    if (result.status === 'Success') console.log(`migration "${result.migrationName}" ${done}`);
    if (result.status === 'Error') console.error(`migration "${result.migrationName}" failed`);
  }
  if (error) throw error;
  if (direction === 'latest') await migrateDbos(env.DATABASE_ADMIN_URL);

  if (direction === 'latest' && env.NODE_ENV !== 'production') await grantDevLogins(db, env);
});
console.log(direction === 'down' ? 'reverted the last migration' : 'migrations up to date');
