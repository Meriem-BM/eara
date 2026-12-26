import { join } from 'node:path';

const EVALS = join(import.meta.dirname, '../..');

/** One file per run. Git-ignored, apart from baselines/. */
export const RESULTS_DIR = join(EVALS, 'results');
export const BASELINES_DIR = join(RESULTS_DIR, 'baselines');

/** Files a person fills in by hand. Git-ignored. */
export const REVIEW_DIR = join(EVALS, 'review');
