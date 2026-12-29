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
