import path from 'node:path';
import { EaraError } from '@eara/core';
import {
  type CallLogger,
  type CallName,
  createPrompts,
  loadPrompt as load,
  type PriceTable,
  type Prompts,
  versionLabel,
} from '@eara/prompts';
import { MODEL_PRICES } from './prices.ts';

// The same path from src/setup and dist/setup.
const PROMPTS_DIR = path.join(import.meta.dirname, '..', '..', 'prompts');

/** We edit prompts in place, so this stays 1. The hash in the label tells the edits apart. */
export const PROMPT_VERSION = 1;

/** Reads `prompts/<name>/v1.md`. */
export const loadPrompt = (name: string, dir = PROMPTS_DIR): Promise<string> =>
  load(dir, name, PROMPT_VERSION);

/** Saved with what a prompt produces, like `extract@v1-3fa9c2/openai:<model>`. */
export const labelOf = (name: string, task: { prompt: string; modelRef: string }): string =>
  versionLabel(name, PROMPT_VERSION, task.prompt, task.modelRef);

/** The prompts kit with Eara's prices and errors. */
export const earaPrompts = (
  log: CallLogger,
  prices: PriceTable = MODEL_PRICES,
  onFailure: (call: CallName) => void = () => {},
): Prompts =>
  createPrompts({
    log,
    onFailure,
    prices,
    toError: (error) =>
      new EaraError(
        error.code === 'output_invalid' ? 'model_output_invalid' : 'unavailable',
        error.message,
      ),
  });
