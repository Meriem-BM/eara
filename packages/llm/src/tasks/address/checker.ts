import type { AddressChecker, AddressCheckInput } from '@eara/core';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';

export interface AddressCheckerOptions {
  model: LanguageModel;
  modelRef: string;
  prompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

/** `reason` first, to weigh before deciding. */
const AddressWire = z.object({ reason: z.string(), addressed: z.boolean() });

export function createAddressChecker(options: AddressCheckerOptions): AddressChecker {
  return {
    version: taskVersion('address', options.promptVersion, options.prompt, options.modelRef),
    check: async (input) => {
      const wire = await callStructured({
        task: 'address',
        model: options.model,
        modelRef: options.modelRef,
        system: options.prompt,
        userMessage: addressMessage(input),
        schema: AddressWire,
        timeoutMs: options.timeoutMs,
        // A late answer to "was that for me?" is no answer: the moment has passed.
        retries: 0,
        reasoningEffort: 'none',
        telemetry: options.telemetry,
      });
      return wire.addressed;
    },
  };
}

function addressMessage(input: AddressCheckInput): string {
  return [
    '<recent>',
    JSON.stringify(input.recent),
    '</recent>',
    '',
    '<line>',
    JSON.stringify(input.line),
    '</line>',
  ].join('\n');
}
