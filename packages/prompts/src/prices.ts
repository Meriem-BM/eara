import type { PriceTable } from './types/prices.ts';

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
