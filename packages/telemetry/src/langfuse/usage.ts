interface Tokens {
  /** All of them, the cached ones too. */
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/** Langfuse adds up every key with "input" in it, so the cached tokens are counted apart. */
export const usageOf = (tokens: Tokens): Record<string, number> => ({
  input: tokens.inputTokens - tokens.cachedInputTokens,
  input_cached_tokens: tokens.cachedInputTokens,
  output: tokens.outputTokens,
});
