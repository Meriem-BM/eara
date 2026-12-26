import type { AgentSurface } from '@eara/core';
import { bookMeetingTool } from './calendar/booking.ts';
import { listMeetingsTool } from './calendar/meetings.ts';
import { howLongKeptTool, sendMyDataTool, setHowLongToKeepTool } from './company/data.ts';
import { removeMemberTool } from './company/members.ts';
import type { Tool } from './definition.ts';
import { closeIssueTool, commentTool, createIssueTool } from './github/change.ts';
import { readGithubFileTool, readGithubTool, searchGithubTool } from './github/read.ts';
import { correctMemoryTool } from './memory/correct.ts';
import { forgetConversationTool, forgetMemoryTool } from './memory/forget.ts';
import { mergeDuplicatesTool, splitDuplicatesTool } from './memory/merge.ts';
import {
  getProjectStateTool,
  getRecordHistoryTool,
  getSourceTool,
  listCommitmentsTool,
} from './memory/records.ts';
import { searchMemoryTool } from './memory/search.ts';
import { answerTool, clarifyTool, introduceTool, noReplyTool, replyTool } from './run/finish.ts';
import { planTool } from './run/plan.ts';
import { readPageTool, searchWebTool } from './web/search.ts';

/** Every tool Eara has. To add one, write it in the file for its subject and list it here. */
export const TOOLS: readonly Tool[] = [
  planTool,

  searchMemoryTool,
  listCommitmentsTool,
  getRecordHistoryTool,
  getProjectStateTool,
  getSourceTool,
  correctMemoryTool,
  forgetMemoryTool,
  forgetConversationTool,
  mergeDuplicatesTool,
  splitDuplicatesTool,

  listMeetingsTool,
  bookMeetingTool,

  searchWebTool,
  readPageTool,

  searchGithubTool,
  readGithubTool,
  readGithubFileTool,
  createIssueTool,
  commentTool,
  closeIssueTool,

  howLongKeptTool,
  setHowLongToKeepTool,
  sendMyDataTool,
  removeMemberTool,

  answerTool,
  replyTool,
  introduceTool,
  clarifyTool,
  noReplyTool,
];

/** Picks the tools a run may use. */
export function toolsetFor(
  surface: AgentSurface,
  options: {
    allowNoReply: boolean;
    private: boolean;
    /** False when the asker's answer would arrive in a different chat, so we can't ask them. */
    askBack?: boolean;
    /** Memory can be changed from here. */
    changesMemory?: boolean;
    /** The company's data can be managed from here. */
    managesData?: boolean;
    /** Web search is set up. */
    usesWeb?: boolean;
    /** GitHub is set up. */
    usesGithub?: boolean;
    /** GitHub can be changed from here. */
    changesGithub?: boolean;
  },
  tools: readonly Tool[] = TOOLS,
): Tool[] {
  return tools.filter(
    (tool) =>
      tool.surfaces.includes(surface) &&
      (tool.name !== noReplyTool.name || options.allowNoReply) &&
      // These need an answer from the asker, so we must be able to ask.
      ((tool.name !== clarifyTool.name && !asksFirst(tool)) || options.askBack !== false) &&
      (tool.privateOnly !== true || options.private) &&
      (tool.changesMemory === undefined ||
        (options.changesMemory === true && options.askBack !== false)) &&
      (tool.managesData === undefined || options.managesData === true) &&
      (tool.usesWeb === undefined || options.usesWeb === true) &&
      (tool.usesGithub === undefined || options.usesGithub === true) &&
      (tool.changesGithub === undefined || options.changesGithub === true),
  );
}

const asksFirst = (tool: Tool) => tool.effect === 'action' && tool.approval === 'ask';
