import { givenFile } from '../../common/cli/given-file.ts';
import { readJson } from '../../common/utils/json.ts';
import { agreement } from '../review/agreement.ts';
import { ReviewFile } from '../schemas/review.ts';

// `pnpm evals:agreement <review file>`: how often the judge agrees with your grades.

const reviewFile = givenFile('pnpm evals:agreement <review file>');
const file = readJson(reviewFile, ReviewFile);
console.log('dimension   agree/graded');
for (const row of agreement(file)) {
  const share = row.graded === 0 ? 'n/a' : `${((row.agree / row.graded) * 100).toFixed(0)}%`;
  console.log(`${row.dimension.padEnd(11)} ${`${row.agree}/${row.graded}`.padEnd(8)} ${share}`);
  for (const questionId of row.disagreements) console.log(`  disagree: ${questionId}`);
}
