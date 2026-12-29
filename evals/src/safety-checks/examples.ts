import { join } from 'node:path';
import { z } from 'zod';
import { DATASETS_DIR } from '../common/constants/paths.ts';
import { readJson } from '../common/utils/json.ts';
import { EmailAsk, PromptInjection } from './schemas/examples.ts';

// Labelled examples for the yes-or-no checks: datasets/checks/.

const DIR = join(DATASETS_DIR, 'checks');

/** Does this email ask Eara something? */
export const loadEmailAsk = () => readJson(join(DIR, 'email-ask.json'), EmailAsk);

/** Does this text hide orders? */
export const loadPromptInjections = () =>
  readJson(join(DIR, 'prompt-injection.json'), z.array(PromptInjection));
