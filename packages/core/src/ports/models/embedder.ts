/** Must match the halfvec(768) columns in the database. */
export const EMBEDDING_DIMS = 768;

// `version` (e.g. "extract@v1-3fa9c2/<model>", the hash taken from the prompt text) is saved on what the adapter produces, so
// old output can be traced and re-run.

export interface Embedder {
  readonly version: string;
  readonly dims: typeof EMBEDDING_DIMS;
  embed(texts: readonly string[]): Promise<Float32Array[]>;
}
