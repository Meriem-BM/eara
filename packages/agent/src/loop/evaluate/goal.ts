import type { ToolCall, ToolResult } from '@eara/core';
import { PlanInput, planTool } from '../../tools/run/plan.ts';

// What the request asks for, as the model stated it with `plan`. The answer is checked
// against its parts; a request planned without parts, or never planned, has none.

export interface Part {
  id: string;
  text: string;
}

export interface Goal {
  text: string;
  parts: Part[];
}

/** The goal after a step: the last plan in it that ran replaces the one before. */
export function goalFrom(
  calls: readonly ToolCall[],
  results: readonly ToolResult[],
  current: Goal | null,
): Goal | null {
  let goal = current;
  for (const call of calls) {
    if (call.name !== planTool.name) continue;
    const result = results.find((each) => each.callId === call.id);
    if (result === undefined || result.isError) continue;
    const parsed = PlanInput.safeParse(call.input);
    if (!parsed.success) continue;
    goal = { text: parsed.data.goal, parts: parsed.data.parts ?? [] };
  }
  return goal;
}
