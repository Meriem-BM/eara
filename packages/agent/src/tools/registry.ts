import type { AgentSurface } from '@eara/core';
import { answerTool } from './answer.ts';
import { getProjectState } from './get-project-state.ts';
import { getRecordHistory } from './get-record-history.ts';
import { getSource } from './get-source.ts';
import { introduceTool } from './introduce.ts';
import type { Tool } from './kit.ts';
import { listCommitments } from './list-commitments.ts';
import { listMeetings } from './list-meetings.ts';
import { noReplyTool } from './no-reply.ts';
import { planTool } from './plan.ts';
import { replyTool } from './reply.ts';
import { searchMemory } from './search-memory.ts';

/** Every tool Eara has. Adding one: write its file, then add it here. */
export const TOOLS: readonly Tool[] = [
  planTool,
  searchMemory,
  listCommitments,
  getRecordHistory,
  getProjectState,
  getSource,
  listMeetings,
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
