import type { AgentSurface } from '@eara/core';
import { listMeetingsTool } from './calendar/meetings.ts';
import type { Tool } from './definition.ts';
import { listCommitmentsTool } from './memory/commitments.ts';
import { getProjectStateTool } from './memory/projects.ts';
import { getRecordHistoryTool, getSourceTool } from './memory/records.ts';
import { searchMemoryTool } from './memory/search.ts';
import { answerTool, clarifyTool, introduceTool, noReplyTool, replyTool } from './run/finish.ts';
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
  clarifyTool,
  noReplyTool,
];

/** The tools a run on this surface may use. */
export function toolsetFor(
  surface: AgentSurface,
  options: {
    allowNoReply: boolean;
    private: boolean;
    /** The asker's answer would come back where the run is: else it can't ask them. */
    askBack?: boolean;
  },
  tools: readonly Tool[] = TOOLS,
): Tool[] {
  return tools.filter(
    (tool) =>
      tool.surfaces.includes(surface) &&
      (tool.name !== noReplyTool.name || options.allowNoReply) &&
      (tool.name !== clarifyTool.name || options.askBack !== false) &&
      (tool.privateOnly !== true || options.private),
  );
}
