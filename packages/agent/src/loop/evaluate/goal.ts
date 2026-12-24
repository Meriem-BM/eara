import type { ToolCall, ToolResult } from '@eara/core';
import { PlanInput, planTool } from '../../tools/run/plan.ts';

// What was asked, as the model listed it in its plan. The answer is checked against these
// parts. Without a plan, there are no parts to check.

export interface Part {
  id: string;
  text: string;
}

export interface Goal {
  text: string;
  parts: Part[];
}

/** Reads the goal from this step's plan. A new plan replaces the previous one. */
export function goalFrom(
  calls: readonly ToolCall[],
  results: readonly ToolResult[],
  current: Goal | null,
): Goal | null {
  const succeeded = new Set(results.filter(({ isError }) => !isError).map(({ callId }) => callId));

  let goal = current;
  for (const { id, name, input } of calls) {
    if (name !== planTool.name || !succeeded.has(id)) continue;
    const plan = PlanInput.safeParse(input).data;
    if (plan !== undefined) goal = { text: plan.goal, parts: plan.parts ?? [] };
  }
  return goal;
}
