// Eara's own agent loop. The model picks tools step by step. This package runs them with the
// asker's access, checks every citation and logs each step.

export {
  type Agent,
  type Answering,
  answerQuestion,
  createAgent,
  type Question,
} from './agent.ts';
export { QUESTIONS_PER_MINUTE } from './constants/limits.ts';
export {
  type AfterCallDeps,
  type FollowUpMessage,
  followUpAfter,
} from './follow-up/after-call.ts';
export type { FollowUpModels } from './follow-up/types/follow-up.ts';
export {
  createMayAsk,
  createMayLookUp,
  type MayAsk,
  type MayLookUp,
  type QuestionLimits,
} from './limits.ts';
export type { AgentDeps } from './loop/deps.ts';
export type { NotedPromise } from './recap/types/recap.ts';
export { writeRecap } from './recap/write.ts';
export { defineActionTool, defineReadTool } from './tools/definition.ts';
export { askWhoIsHere, turnedAwayIn } from './tools/meeting/confirm.ts';
export { type MeetingNote, notesIn } from './tools/meeting/notes.ts';
export { TOOLS, toolsetFor } from './tools/registry.ts';
export type { OutsideItem } from './tools/types/citable.ts';
export type {
  ActionTool,
  ReadTool,
  TerminalTool,
  Tool,
  ToolContext,
  ToolOutput,
} from './tools/types/tool.ts';
