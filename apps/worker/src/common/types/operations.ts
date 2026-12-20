import type { AgentOperations, Clock, OperationReconcile, Scope } from '@eara/core';

/** What a tool made under a key, as the receipt to keep; null when nothing was made. */
export type FindByKey = (scope: Scope, key: string) => Promise<{ receipt: unknown } | null>;

export interface ReconcileDeps {
  reconcile: OperationReconcile;
  operations: Pick<AgentOperations, 'settle'>;
  /** A lookup for each tool that can tell; one without is left as it is. */
  finders: Readonly<Record<string, FindByKey>>;
  clock: Clock;
}
