import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { reviewFileFor } from '../review/agreement.ts';
import { pickForReview, ResultRun } from '../review/pick.ts';

// `pnpm evals:review <results file>`: writes evals/review/<same name> with up to 30
// answers to grade by hand. Fill in each `human` grade, then run `pnpm evals:agreement`.

const { positionals } = parseArgs({ allowPositionals: true });
const given = positionals[0];
if (given === undefined) throw new Error('usage: pnpm evals:review <results file>');
// pnpm runs this inside evals/; a relative path is meant from where the command was typed.
const resultsFile = resolve(process.env['INIT_CWD'] ?? process.cwd(), given);

const { runs } = z
  .object({ runs: z.array(ResultRun) })
  .parse(JSON.parse(readFileSync(resultsFile, 'utf8')));
const dir = join(import.meta.dirname, '../../review');
const out = join(dir, basename(resultsFile));
if (existsSync(out)) throw new Error(`${out} exists; grades in it would be lost`);

const review = reviewFileFor(basename(resultsFile), pickForReview(runs));
mkdirSync(dir, { recursive: true });
writeFileSync(out, `${JSON.stringify(review, null, 2)}\n`);
console.log(`${review.items.length} answers to grade: ${out}`);
console.log('Fill in each "human" grade (true / false), then: pnpm evals:agreement <that file>');
