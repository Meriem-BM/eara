/** A number Langfuse keeps on a trace, charted and filtered by name. */
export interface Score {
  /** Given, a later score with the same id replaces it. */
  id?: string;
  traceId: string;
  name: string;
  /** BOOLEAN is 1 or 0. */
  value: number | string;
  dataType: 'NUMERIC' | 'BOOLEAN' | 'CATEGORICAL';
}

export type Words = <T>(value: T) => T | undefined;

// What the whole trace is about, set on each of its observations. (The SDK's
// propagateAttributes would need a global context manager to do the same.)
export interface TraceFields {
  name: string;
  tags: string[];
  /** Also a tag, which is what the dashboard can be filtered by. */
  workspaceId?: string;
  userId?: string;
  sessionId?: string;
  metadata?: Record<string, string>;
}
