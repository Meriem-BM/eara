import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readDbEnv } from '@eara/db/env';
import { REVIEW_DIR } from '../../common/constants/paths.ts';
import { unhelpfulRuns } from '../../common/setup/database/feedback.ts';
import { anonymous } from '../review/anonymous.ts';

// `pnpm evals:from-feedback`: what people asked and gave a 👎, as drafts of new cases. Names,
// addresses, links and long numbers are taken out, and the file stays on this machine
// (evals/review/ is git-ignored). Calls no model. To make one a real case: rewrite it about one
// of the made-up companies, say what a good reply does, and move it to that company's cases/.

const MAX_DRAFTS = 50;

const runs = await unhelpfulRuns(readDbEnv().DATABASE_ADMIN_URL, MAX_DRAFTS);
if (runs.length === 0) {
  console.log('No 👎 yet.');
} else {
  const drafts = runs.map(({ id, question, origin, names }) => ({
    id: `feedback-${id.slice(0, 8)}`,
    askedIn: origin,
    message: anonymous(question, names),
    askedBy: '',
    where: '',
    expect: { finish: '', task: '' },
  }));
  mkdirSync(REVIEW_DIR, { recursive: true });
  const file = join(REVIEW_DIR, `feedback-${new Date().toISOString().slice(0, 10)}.json`);
  writeFileSync(file, `${JSON.stringify(drafts, null, 2)}\n`);
  console.log(`${drafts.length} drafts: ${file}`);
  console.log('Read each one for private details before it goes anywhere.');
}
