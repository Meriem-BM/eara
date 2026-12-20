import type { ToolCall, TracedStep, TracedToolStep } from '@eara/core';
import { z } from 'zod';
import type { ActionTool, ReadTool, Tool } from '../../tools/definition.ts';
import { answerTool, clarifyTool, introduceTool, replyTool } from '../../tools/run/finish.ts';
import { planTool } from '../../tools/run/plan.ts';

// What the loop allows at each step: which tools may end the run, and which calls it
// refuses to run. Pure decisions; step.ts and calls.ts carry them out.

/** Codes the loop gives a call it won't run. The metrics count these as refused. */
const REFUSAL_CODES: ReadonlySet<string> = new Set([
  'unknown_tool',
  'invalid_input',
  'not_offered',
  'too_many_calls',
  'needs_plan',
  'one_action',
]);

export const refused = (step: TracedToolStep) =>
  step.errorCode !== null && REFUSAL_CODES.has(step.errorCode);

/**
 * A lookup that ran (whatever it found), as opposed to a plan or a call the loop refused.
 * The loop decides with it whether the run looked, and the metrics count with it.
 */
export const isLookup = (step: TracedStep): step is TracedToolStep =>
  step.kind === 'tool' && step.tool !== planTool.name && !refused(step);

interface Refusal {
  code: string;
  /** Told to the model, so it can do otherwise. */
  message: string;
}

/** Where the run is when the model takes its next step. */
export interface StepState {
  /** The last step may only finish, so a run never just stops. */
  last: boolean;
  /** Something from memory is in the conversation. */
  readMemory: boolean;
  /** A lookup ran (whatever it found). */
  looked: boolean;
  /** The run asked the asker a question already. */
  clarified: boolean;
}

/** The finishing tools the model may end the run with at this step. */
export function offeredFinishes(finishing: readonly string[], step: StepState): string[] {
  // By the last step it was looking something up: an introduction, or a question back
  // after a long search, would be no answer.
  const notLast = new Set([introduceTool.name, clarifyTool.name]);
  const ending = step.last ? finishing.filter((name) => !notLast.has(name)) : finishing;
  return ending.filter(
    (name) =>
      // Once memory was read, an uncited reply could repeat it: only `answer` may finish.
      !(step.readMemory && name === replyTool.name) &&
      // One question per run: once answered, it answers.
      !(step.clarified && name === clarifyTool.name) &&
      // An answer, an abstention too, comes after a look: "nothing found" must mean it looked.
      !(!step.looked && !step.last && name === answerTool.name),
  );
}

/** Whether the loop runs a call: the tool to run, or why it won't. */
export type CallVerdict = { run: ReadTool | ActionTool } | { refuse: Refusal };

export function verdictOn(
  tool: Tool | undefined,
  call: ToolCall,
  state: { position: number; maxCallsPerStep: number; planned: boolean },
): CallVerdict {
  const refuse = (code: string, message: string): CallVerdict => ({ refuse: { code, message } });
  if (state.position >= state.maxCallsPerStep) {
    return refuse('too_many_calls', `At most ${state.maxCallsPerStep} calls a step.`);
  }
  if (tool === undefined) return refuse('unknown_tool', `There is no tool named "${call.name}".`);
  if (tool.effect === 'terminal') {
    // A well-formed one gets here only when it wasn't offered at this step.
    const issues = tool.input.safeParse(call.input).error;
    if (issues !== undefined) return refuse('invalid_input', z.prettifyError(issues));
    return refuse('not_offered', notOfferedBecause(tool.name));
  }
  // Nothing changes outside Eara before the run has said what it will do.
  if (tool.effect === 'action' && !state.planned) {
    return refuse(
      'needs_plan',
      'Plan first: call `plan` with the steps you will take, then take them.',
    );
  }
  return { run: tool };
}

const notOfferedBecause = (name: string): string =>
  name === clarifyTool.name
    ? 'You asked already, and they replied: answer with what they said, or abstain.'
    : name === replyTool.name
      ? 'You looked up the team memory in this conversation: finish with `answer`, citing what you found, or abstain.'
      : name === answerTool.name
        ? 'Look it up first: search memory (or use a more specific tool) before you answer or abstain.'
        : 'Not offered at this step.';
