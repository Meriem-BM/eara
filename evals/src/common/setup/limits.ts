import type { PromptedModel } from '@eara/llm';
import type { Budget } from '../types/budget.ts';

/** Wraps paid work, so it first checks that there is money left. */
export function limitedBy(budget: Budget) {
  const within =
    <A extends unknown[], R>(work: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      budget.check();
      return work(...args);
    };
  const askWithin = (model: PromptedModel): PromptedModel => ({
    version: model.version,
    ask: (message, schema) => within(() => model.ask(message, schema))(),
  });
  return { within, askWithin };
}
