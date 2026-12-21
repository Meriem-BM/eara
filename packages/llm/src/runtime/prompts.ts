import path from 'node:path';
import { EaraError } from '@eara/core';
import {
  type CallLogger,
  createPrompts,
  loadPrompt as load,
  type PriceTable,
  type Prompts,
} from '@eara/prompts';
import { MODEL_PRICES } from './prices.ts';

// Same relative path from src/runtime and dist/runtime.
const PROMPTS_DIR = path.join(import.meta.dirname, '..', '..', 'prompts');

/** Reads prompts/<name>/v<version>.md. Called at startup, so a missing prompt stops the server. */
export const loadPrompt = (name: string, version: number, dir = PROMPTS_DIR): Promise<string> =>
  load(dir, name, version);

/** Eara's prompts: its prices, and its own errors, which the API and the agent handle. */
export const earaPrompts = (log: CallLogger, prices: PriceTable = MODEL_PRICES): Prompts =>
  createPrompts({
    log,
    prices,
    toError: (error) =>
      new EaraError(
        error.code === 'output_invalid' ? 'model_output_invalid' : 'unavailable',
        error.message,
      ),
  });
