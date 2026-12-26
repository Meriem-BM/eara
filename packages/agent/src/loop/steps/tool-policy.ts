import type { ToolCall, TracedStep, TracedToolStep } from '@eara/core';
import { z } from 'zod';
import type { ActionTool, ReadTool, Tool } from '../../tools/definition.ts';
import { answerTool, clarifyTool, introduceTool, replyTool } from '../../tools/run/finish.ts';
import { planTool } from '../../tools/run/plan.ts';
import { REFUSED } from './failure.ts';

// Decides what is allowed at each step. That means which tools can end the run, and which
// calls we refuse.

/** The call never ran, because the loop refused it or its input was invalid. */
export const refused = ({ errorCode }: TracedToolStep) =>
  errorCode !== null && (REFUSED.has(errorCode) || errorCode === 'invalid_input');

/** True for a lookup that ran, even if it found nothing. Plans and refused calls don't count. */
export const isLookup = (step: TracedStep): step is TracedToolStep =>
  step.kind === 'tool' && step.tool !== planTool.name && !refused(step);

interface Refusal {
  code: string;
  /** Tells the model why, so it can do something else. */
  message: string;
}

/** What has happened so far, before the model's next step. */
export interface StepState {
  /** The last step may only finish, so a run always ends with a reply. */
  last: boolean;
  /** The model has seen something from memory. */
  readMemory: boolean;
  /** At least one lookup ran, even if it found nothing. */
  looked: boolean;
  /** The run already asked the asker a question. */
  clarified: boolean;
}

/** The tools the model may use to end the run at this step. */
export function offeredFinishes(finishing: readonly string[], step: StepState): string[] {
  // After looking things up, an introduction or a question would not be a useful ending.
  const notLast = new Set([introduceTool.name, clarifyTool.name]);
  const ending = step.last ? finishing.filter((name) => !notLast.has(name)) : finishing;
  return ending.filter(
    (name) =>
      // After reading memory, the model must use `answer`, so that every fact is cited.
      !(step.readMemory && name === replyTool.name) &&
      // Only one question per run.
      !(step.clarified && name === clarifyTool.name) &&
      // It must look something up before it answers, or before it says it found nothing.
      !(!step.looked && !step.last && name === answerTool.name),
  );
}

/** The tool to run, or why we refuse. */
export type CallVerdict = { run: ReadTool | ActionTool } | { refuse: Refusal };

export function verdictOn(
  tool: Tool | undefined,
  call: ToolCall,
  state: {
    position: number;
    maxCallsPerStep: number;
    planned: boolean;
  },
): CallVerdict {
  const refuse = (code: string, message: string): CallVerdict => ({ refuse: { code, message } });
  if (state.position >= state.maxCallsPerStep) {
    return refuse('too_many_calls', `At most ${state.maxCallsPerStep} calls a step.`);
  }
  if (tool === undefined) return refuse('unknown_tool', `There is no tool named "${call.name}".`);
  if (tool.effect === 'terminal') {
    // The call is valid, but this tool isn't allowed at this step.
    const issues = tool.input.safeParse(call.input).error;
    if (issues !== undefined) return refuse('invalid_input', z.prettifyError(issues));
    return refuse('not_offered', notOfferedBecause(tool.name));
  }
  // A change needs a plan first.
  if (tool.effect === 'action' && !state.planned) {
    return refuse(
      'needs_plan',
      'Plan first: call `plan` with the steps you will take, then take them.',
    );
  }
  return { run: tool };
}

function notOfferedBecause(name: string): string {
  switch (name) {
    case clarifyTool.name:
      return 'You asked already, and they replied: answer with what they said, or abstain.';
    case replyTool.name:
      return 'You looked up the team memory in this conversation: finish with `answer`, citing what you found, or abstain.';
    case answerTool.name:
      return 'Look it up first: search memory (or use a more specific tool) before you answer or abstain.';
    default:
      return 'Not offered at this step.';
  }
}
