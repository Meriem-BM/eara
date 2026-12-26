import { AsyncLocalStorage } from 'node:async_hooks';
import type { SpanContext } from '@opentelemetry/api';
import type { TraceFields } from './traces.ts';

/** What the code now running is part of, so the model calls it makes can be found from it. */
export interface Within {
  trace: Partial<TraceFields>;
  /** What to put a call inside. Without it, a call is its own trace. */
  parent?: SpanContext;
}

const current = new AsyncLocalStorage<Within>();

export const runWithin = <T>(within: Within, run: () => T): T => current.run(within, run);
export const runningWithin = (): Within | undefined => current.getStore();
