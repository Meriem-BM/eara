import type { IngestResult } from '@eara/core';
import type { WriteDeps } from '../../deps.ts';

export function ingestResult(
  deps: WriteDeps,
  started: Date,
  threadId: string,
  episodes: number,
  records: IngestResult['records'],
): IngestResult {
  return {
    threadId,
    episodes,
    records,
    extractor: deps.extractor.version,
    resolver: deps.resolver.version,
    ms: deps.clock.now().getTime() - started.getTime(),
  };
}

export const noOp = (deps: WriteDeps, threadId: string, started: Date): IngestResult =>
  ingestResult(deps, started, threadId, 0, {
    created: 0,
    duplicates: 0,
    superseded: 0,
    contradictions: 0,
    fulfilled: 0,
  });
