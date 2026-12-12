/**
 * USD per million tokens, keyed by the MODEL_* value ("openai:<model>"). Fill in
 * an entry when a model is chosen; models without one are logged with tokens only.
 */
export interface ModelPrice {
  inputPerMillion: number;
  /** Input served from the provider's prompt cache. Absent = billed as normal input. */
  cachedInputPerMillion?: number;
  /** Absent for embedding models. */
  outputPerMillion?: number;
}

export type PriceTable = Readonly<Record<string, ModelPrice>>;

// Standard-tier list prices as of December 2026.
export const MODEL_PRICES: PriceTable = {
  'openai:gpt-6.2-astra': { inputPerMillion: 8, cachedInputPerMillion: 0.4, outputPerMillion: 40 },
  'openai:gpt-6.2-sol': { inputPerMillion: 2, cachedInputPerMillion: 0.1, outputPerMillion: 10 },
  'openai:gpt-6.1-terra': { inputPerMillion: 1, cachedInputPerMillion: 0.05, outputPerMillion: 5 },
  // Third-party list price, not yet checked against OpenAI's pricing page.
  'openai:gpt-6-luna': { inputPerMillion: 0.1, outputPerMillion: 0.5 },
  'openai:text-embedding-3-small': { inputPerMillion: 0.02 },
};

export function costUsd(
  prices: PriceTable,
  model: string,
  /** `input` includes `cachedInput`, as providers report it. */
  tokens: { input: number; cachedInput: number; output: number },
): number | undefined {
  const price = prices[model];
  if (price === undefined) return undefined;
  const cachedRate = price.cachedInputPerMillion ?? price.inputPerMillion;
  return (
    ((tokens.input - tokens.cachedInput) * price.inputPerMillion +
      tokens.cachedInput * cachedRate +
      tokens.output * (price.outputPerMillion ?? 0)) /
    1_000_000
  );
}
