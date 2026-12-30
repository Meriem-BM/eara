import type { RecapInput } from '@eara/core';

export interface NotedPromise {
  text: string;
  /** A day (YYYY-MM-DD), or null when nobody named one. */
  due: string | null;
}

export interface RecapRequest extends Pick<RecapInput, 'call' | 'reader'> {
  noted: { decided: readonly string[]; promised: readonly NotedPromise[] };
}
