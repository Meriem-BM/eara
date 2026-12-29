import { EaraError } from '@eara/core';
import type { PromptedModel } from '@eara/llm';
import type { z } from 'zod';

/** A grade that doesn't add up is asked for again this many times. */
const MAX_RETRIES = 2;

/** A judge's miscount is worth asking again: one bad grade must not cost a whole run. */
export async function askAgain<S extends z.ZodType>(
  model: PromptedModel,
  message: string,
  schema: S,
): Promise<z.infer<S>> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await model.ask(message, schema);
    } catch (error) {
      const malformed = error instanceof EaraError && error.code === 'model_output_invalid';
      if (!malformed || tries >= MAX_RETRIES) throw error;
    }
  }
}
