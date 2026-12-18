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
import { replyTool } from './reply.ts';
import { searchMemory } from './search-memory.ts';

/** Every tool Eara has. Adding one: write its file, then add it here. */
export const TOOLS: readonly Tool[] = [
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

/** The tools a run on this surface may use. */
export function toolsetFor(
  surface: AgentSurface,
  options: { allowNoReply: boolean; private: boolean },
  tools: readonly Tool[] = TOOLS,
): Tool[] {
  return tools.filter(
    (tool) =>
      tool.surfaces.includes(surface) &&
      (tool.name !== noReplyTool.name || options.allowNoReply) &&
      (tool.privateOnly !== true || options.private),
  );
}
