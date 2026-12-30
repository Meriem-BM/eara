import type { AgentSurface } from '@eara/core';
import { bookMeetingTool } from './calendar/booking.ts';
import { joinMeetingTool } from './calendar/join.ts';
import { listMeetingsTool } from './calendar/meetings.ts';
import { howLongKeptTool, sendMyDataTool, setHowLongToKeepTool } from './company/data.ts';
import { removeMemberTool } from './company/members.ts';
import type { Service } from './constants/services.ts';
import { closeIssueTool, commentTool, createIssueTool } from './github/change.ts';
import { readGithubFileTool, readGithubTool, searchGithubTool } from './github/read.ts';
import { draftFollowUpTool } from './meeting/follow-up.ts';
import { sendMessageTool } from './meeting/message.ts';
import { dropNoteTool, listNotesTool, noteForLaterTool } from './meeting/notes.ts';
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
import { answerTool, clarifyTool, introduceTool, replyTool } from './run/finish.ts';
import { planTool } from './run/plan.ts';
import type { Tool } from './types/tool.ts';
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
  joinMeetingTool,

  sendMessageTool,
  noteForLaterTool,
  listNotesTool,
  dropNoteTool,
  draftFollowUpTool,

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
];

/** Picks the tools a run may use. */
export function toolsetFor(
  surface: AgentSurface,
  options: {
    private: boolean;
    /** False when the asker's answer would arrive in a different chat, so we can't ask them. */
    askBack?: boolean;
    /** Memory can be changed from here. */
    changesMemory?: boolean;
    /** Leaves out the changes that are made at once. */
    asksFirst?: boolean;
    /** What is set up on this server. */
    has?: readonly Service[];
  },
  tools: readonly Tool[] = TOOLS,
): Tool[] {
  return tools.filter(
    (tool) =>
      tool.surfaces.includes(surface) &&
      // These need an answer from the asker, so we must be able to ask.
      ((tool.name !== clarifyTool.name && !asksFirst(tool)) || options.askBack !== false) &&
      (options.asksFirst !== true || tool.effect !== 'action' || asksFirst(tool)) &&
      (tool.privateOnly !== true || options.private) &&
      (tool.changesMemory === undefined ||
        (options.changesMemory === true && options.askBack !== false)) &&
      (tool.needs === undefined || options.has?.includes(tool.needs) === true),
  );
}

const asksFirst = (tool: Tool) => tool.effect === 'action' && tool.approval === 'ask';
