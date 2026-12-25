import type { TracedStep } from '@eara/core';
import type { Tool } from '../../tools/definition.ts';
import { plans } from '../guardrails/verify.ts';
import { PROPOSED_OUTPUT } from './trace.ts';

// Works out from the steps what a run did to memory.

type Tools = ReadonlyMap<string, Tool>;

/**
 * True when the message asked for a memory change, so it isn't saved as a note. This
 * includes a run that only planned to forget something.
 */
export function askedToChangeMemory(steps: readonly TracedStep[], tools: Tools): boolean {
  if (changesIn(steps, tools).length > 0) return true;

  const forgetting = new Set(
    [...tools.values()].filter((tool) => tool.changesMemory === 'forgets').map(({ name }) => name),
  );
  return steps.some((step) => step.kind === 'tool' && plans(step, forgetting));
}

/** When something was forgotten, the run must not keep its words either. */
export function forgot(steps: readonly TracedStep[], tools: Tools): boolean {
  return changesIn(steps, tools).some(
    ({ tool, output }) =>
      tools.get(tool)?.changesMemory === 'forgets' && output !== PROPOSED_OUTPUT,
  );
}

/** The same steps with all text removed. */
export const wordless = (steps: readonly TracedStep[]): TracedStep[] => steps.map(withoutWords);

function withoutWords(step: TracedStep): TracedStep {
  switch (step.kind) {
    case 'tool':
      return { ...step, input: null, output: null };
    case 'model':
      return { ...step, calls: step.calls.map(({ name }) => ({ name, input: null })) };
    case 'state':
      return step;
  }
}

/** The memory changes that were made or proposed. */
const changesIn = (steps: readonly TracedStep[], tools: Tools) =>
  steps
    .filter((step) => step.kind === 'tool')
    .filter(
      ({ tool, errorCode }) => errorCode === null && tools.get(tool)?.changesMemory !== undefined,
    );
