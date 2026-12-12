import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { agreement, ReviewFile } from '../review/agreement.ts';

// `pnpm evals:agreement <review file>`: how often the judge agrees with your grades.

const { positionals } = parseArgs({ allowPositionals: true });
const given = positionals[0];
if (given === undefined) throw new Error('usage: pnpm evals:agreement <review file>');
// pnpm runs this inside evals/; a relative path is meant from where the command was typed.
const reviewFile = resolve(process.env['INIT_CWD'] ?? process.cwd(), given);

const file = ReviewFile.parse(JSON.parse(readFileSync(reviewFile, 'utf8')));
console.log('dimension   agree/graded');
for (const row of agreement(file)) {
  const share = row.graded === 0 ? 'n/a' : `${((row.agree / row.graded) * 100).toFixed(0)}%`;
  console.log(`${row.dimension.padEnd(11)} ${`${row.agree}/${row.graded}`.padEnd(8)} ${share}`);
  for (const questionId of row.disagreements) console.log(`  disagree: ${questionId}`);
}
