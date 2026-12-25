/** USD per million tokens. A model without an entry is logged with tokens only. */
export interface ModelPrice {
  inputPerMillion: number;
  /** Input served from the provider's prompt cache. Absent = billed as normal input. */
  cachedInputPerMillion?: number;
  /** Absent for embedding models. */
  outputPerMillion?: number;
}

/** Keyed by the model's ref, as the caller names it ("openai:<model>"). */
export type PriceTable = Readonly<Record<string, ModelPrice>>;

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
