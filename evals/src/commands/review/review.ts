import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { REVIEW_DIR } from '../../config/paths.ts';
import { reviewFileFor } from '../../review/agreement.ts';
import { pickForReview, ResultRun } from '../../review/pick.ts';
import { givenFile } from '../common/given-file.ts';

// `pnpm evals:review <results file>`: writes evals/review/<same name> with up to 30
// answers to grade by hand. Fill in each `human` grade, then run `pnpm evals:agreement`.

const resultsFile = givenFile('pnpm evals:review <results file>');
const { runs } = z
  .object({ runs: z.array(ResultRun) })
  .parse(JSON.parse(readFileSync(resultsFile, 'utf8')));
const out = join(REVIEW_DIR, basename(resultsFile));
if (existsSync(out)) throw new Error(`${out} exists; grades in it would be lost`);

const review = reviewFileFor(basename(resultsFile), pickForReview(runs));
mkdirSync(REVIEW_DIR, { recursive: true });
writeFileSync(out, `${JSON.stringify(review, null, 2)}\n`);
console.log(`${review.items.length} answers to grade: ${out}`);
console.log('Fill in each "human" grade (true / false), then: pnpm evals:agreement <that file>');
