import type { AgentSurface } from '@eara/core';
import { listMeetingsTool } from './calendar/meetings.ts';
import type { Tool } from './definition.ts';
import { listCommitmentsTool } from './memory/commitments.ts';
import { getProjectStateTool } from './memory/projects.ts';
import { getRecordHistoryTool, getSourceTool } from './memory/records.ts';
import { searchMemoryTool } from './memory/search.ts';
import { answerTool, introduceTool, noReplyTool, replyTool } from './run/finish.ts';
import { planTool } from './run/plan.ts';

/** Every tool Eara has. Adding one: put it in the file of its subject, then add it here. */
export const TOOLS: readonly Tool[] = [
  planTool,

  searchMemoryTool,
  listCommitmentsTool,
  getRecordHistoryTool,
  getProjectStateTool,
  getSourceTool,

  listMeetingsTool,

  answerTool,
  replyTool,
  introduceTool,
  noReplyTool,
];

/**
 * The tools a run on this surface may use. `plan` comes only with a tool that changes
 * something: a question answered from memory gains nothing from planning first.
 */
export function toolsetFor(
  surface: AgentSurface,
  options: { allowNoReply: boolean; private: boolean },
  tools: readonly Tool[] = TOOLS,
): Tool[] {
  const usable = tools.filter(
    (tool) =>
      tool.surfaces.includes(surface) &&
      (tool.name !== noReplyTool.name || options.allowNoReply) &&
      (tool.privateOnly !== true || options.private),
  );
  const acts = usable.some((tool) => tool.effect === 'action');
  return acts ? usable : usable.filter((tool) => tool.name !== planTool.name);
}
