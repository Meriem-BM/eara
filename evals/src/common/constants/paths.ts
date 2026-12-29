import { join } from 'node:path';

const EVALS = join(import.meta.dirname, '../../..');

/** The companies we made up, and the labelled examples. */
export const DATASETS_DIR = join(EVALS, 'datasets');

/** What a run saves so as not to pay or download twice. Git-ignored. */
export const CACHE_DIR = join(EVALS, '.cache');

/** One file per run. Git-ignored, apart from baselines/. */
export const RESULTS_DIR = join(EVALS, 'results');
export const BASELINES_DIR = join(RESULTS_DIR, 'baselines');

/** Files a person fills in by hand. Git-ignored. */
export const REVIEW_DIR = join(EVALS, 'review');
