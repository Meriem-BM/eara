import type { ResolveInput, Resolver } from '@eara/core';
import type { LanguageModel } from 'ai';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { ResolveWire, toResolveOutput } from './schema.ts';

export interface ResolverOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

export function createResolver(options: ResolverOptions): Resolver {
  return {
    version: `resolve@v${options.promptVersion}/${options.modelRef}`,
    classify: async (input) => {
      const wire = await callStructured({
        task: 'resolve',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: resolutionMessage(input),
        schema: ResolveWire,
        timeoutMs: options.timeoutMs,
        telemetry: options.telemetry,
      });
      return toResolveOutput(wire);
    },
  };
}

/** Only what the decision needs: no workspace ids, audiences or other internals. */
function resolutionMessage(input: ResolveInput): string {
  const candidate = {
    kind: input.candidate.kind,
    content: input.candidate.content,
    quote: input.candidate.quote,
    speaker: input.candidate.speaker,
    validFrom: input.candidate.validFrom ?? null,
  };
  const existing = input.existing.map((record) => ({
    id: record.id,
    kind: record.kind,
    content: record.content,
    validFrom: record.validFrom.toISOString(),
    commitmentState: record.commitmentState,
  }));
  return [
    '<candidate>',
    JSON.stringify(candidate, null, 2),
    '</candidate>',
    '',
    '<existing_records>',
    JSON.stringify(existing, null, 2),
    '</existing_records>',
  ].join('\n');
}
