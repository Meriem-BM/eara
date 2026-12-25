/** Must match the halfvec(768) columns in the database. */
export const EMBEDDING_DIMS = 768;

export interface Embedder {
  readonly version: string;
  readonly dims: typeof EMBEDDING_DIMS;
  embed(texts: readonly string[]): Promise<Float32Array[]>;
}
