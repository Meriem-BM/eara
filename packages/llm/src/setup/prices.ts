import type { PriceTable } from '@eara/prompts';
import { type LlmEnv, smallModelOf } from './config.ts';

/**
 * US dollars per million tokens. A call to a model that isn't here is logged without a cost.
 * Standard list prices, checked on OpenAI's pricing page on 2026-12-23. The last two only judge
 * public benchmarks, and were checked on the AI Gateway's list on 2026-12-29.
 */
export const MODEL_PRICES: PriceTable = {
  'openai:gpt-6.2-astra': { inputPerMillion: 8, cachedInputPerMillion: 0.4, outputPerMillion: 40 },
  'openai:gpt-6.2-sol': { inputPerMillion: 2, cachedInputPerMillion: 0.1, outputPerMillion: 10 },
  'openai:gpt-6.1-terra': { inputPerMillion: 1, cachedInputPerMillion: 0.05, outputPerMillion: 5 },
  'openai:gpt-6-luna': { inputPerMillion: 0.1, cachedInputPerMillion: 0.01, outputPerMillion: 0.5 },
  'openai:text-embedding-3-small': { inputPerMillion: 0.02 },
  'openai:gpt-4o': { inputPerMillion: 2.5, cachedInputPerMillion: 1.25, outputPerMillion: 10 },
  'openai:gpt-5': { inputPerMillion: 1.25, cachedInputPerMillion: 0.13, outputPerMillion: 10 },
};

/** Stops startup when a model the agent pays for has no price. Its cost limit would never be reached. */
export function requireAgentPrices(env: LlmEnv, prices: PriceTable = MODEL_PRICES): void {
  const models = [env.MODEL_AGENT, smallModelOf(env)];
  const unpriced = [...new Set(models)].filter((model) => prices[model] === undefined);
  if (unpriced.length === 0) return;
  throw new Error(
    `No price for ${unpriced.join(', ')}, so the agent's cost limit can't work. Add it to MODEL_PRICES in packages/llm/src/setup/prices.ts.`,
  );
}
