import type { PriceTable } from '@eara/prompts';

/** USD per million tokens, keyed by the MODEL_* value. A model without one is logged with tokens only. */
// Standard-tier list prices as of December 2026.
export const MODEL_PRICES: PriceTable = {
  'openai:gpt-6.2-astra': { inputPerMillion: 8, cachedInputPerMillion: 0.4, outputPerMillion: 40 },
  'openai:gpt-6.2-sol': { inputPerMillion: 2, cachedInputPerMillion: 0.1, outputPerMillion: 10 },
  'openai:gpt-6.1-terra': { inputPerMillion: 1, cachedInputPerMillion: 0.05, outputPerMillion: 5 },
  // Third-party list price, not yet checked against OpenAI's pricing page.
  'openai:gpt-6-luna': { inputPerMillion: 0.1, outputPerMillion: 0.5 },
  'openai:text-embedding-3-small': { inputPerMillion: 0.02 },
};
