import { EaraError, type IngestResult, type MemorySave } from '@eara/core';
import { startObservation } from '@langfuse/tracing';
import { traceAttributes } from './traces.ts';
import type { Score } from './types/traces.ts';
import { runWithin } from './within.ts';

// A meeting, chat or email becoming memory, as one trace with its model calls inside.

export async function followSave(
  save: MemorySave,
  run: () => Promise<IngestResult>,
  sendScore: (score: Score) => void,
): Promise<IngestResult> {
  const { workspaceId, channel, messages, late } = save;
  const span = startObservation('save memory', { metadata: { messages, late } });
  const trace = { name: `memory: ${channel}`, tags: ['memory', channel], workspaceId };
  span.otelSpan.setAttributes(traceAttributes(trace));
  const saved = (value: 0 | 1) =>
    sendScore({ traceId: span.traceId, name: 'memory_saved', value, dataType: 'BOOLEAN' });

  try {
    const result = await runWithin({ trace, parent: span.otelSpan.spanContext() }, run);
    span.update({ metadata: { threadId: result.threadId, episodes: result.episodes } });
    saved(1);
    for (const [name, value] of Object.entries(numbersOf(save, result))) {
      sendScore({ traceId: span.traceId, name, value, dataType: 'NUMERIC' });
    }
    return result;
  } catch (error) {
    span.update({ level: 'ERROR', statusMessage: codeOf(error) });
    saved(0);
    throw error;
  } finally {
    span.end();
  }
}

function numbersOf(save: MemorySave, { records }: IngestResult): Record<string, number> {
  return {
    memory_wait_ms: Math.max(0, Date.now() - save.lastSaidAt.getTime()),
    records_created: records.created,
    records_duplicate: records.duplicates,
    records_superseded: records.superseded,
    records_contradicting: records.contradictions,
    records_fulfilled: records.fulfilled,
  };
}

/** Our own codes only: another error's message may hold what was said. */
const codeOf = (error: unknown): string => (error instanceof EaraError ? error.code : 'unexpected');
