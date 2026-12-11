import { readDbEnv } from '../common/env.ts';
import { seedFernway, stableUuid } from './fernway.ts';

// `pnpm db:seed`: the Fernway dev workspace. Prints the ids the CLI needs.
// The evals use their own workspace, so they never touch this one.

const env = readDbEnv();
const workspace = { id: stableUuid('workspace:fernway-dev'), name: 'Fernway' };
const seeded = await seedFernway(env.DATABASE_ADMIN_URL, workspace);

console.log(`db:seed: workspace "${workspace.name}" ${seeded.workspaceId}`);
for (const person of seeded.people) {
  const kind = person.userId === null ? 'contact' : person.role;
  console.log(`  ${person.displayName.padEnd(16)} ${person.personId}  (${kind})`);
}
