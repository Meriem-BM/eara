import type { ResolveInput, Resolver } from '@eara/core';
import { asData } from '@eara/guard';
import { promptOf, type TaskOptions } from '../../runtime/task.ts';
import { ResolveWire, toResolveOutput } from './schema.ts';

export function createResolver(options: TaskOptions): Resolver {
  const prompt = promptOf('resolve', options, ResolveWire);
  return {
    version: prompt.version,
    classify: async (input) => {
      const wire = await prompt.run(resolutionMessage(input));
      return toResolveOutput(
        wire,
        input.existing.map((record) => record.id),
      );
    },
  };
}

/**
 * Only what the decision needs: no ids, audiences or other internals. Compact JSON,
 * since indentation is paid for on every call.
 */
function resolutionMessage(input: ResolveInput): string {
  const candidate = {
    kind: input.candidate.kind,
    content: input.candidate.content,
    quote: input.candidate.quote,
    speaker: input.candidate.speaker,
    validFrom: input.candidate.validFrom ?? null,
  };
  const existing = input.existing.map((record, index) => ({
    record: index + 1,
    kind: record.kind,
    content: record.content,
    validFrom: record.validFrom.toISOString(),
    commitmentState: record.commitmentState,
  }));
  return [asData('candidate', candidate), '', asData('existing_records', existing)].join('\n');
}
