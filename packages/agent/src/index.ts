// Eara's own agent loop. The model picks tools step by step. This package runs them with the
// asker's access, checks every citation and logs each step.

export {
  type Agent,
  type Answering,
  answerQuestion,
  createAgent,
  type Question,
  replyToMessage,
} from './agent.ts';
export {
  createMayAsk,
  createMayLookUp,
  LIMITS,
  type MayAsk,
  type MayLookUp,
  QUESTIONS_PER_MINUTE,
  type QuestionLimits,
} from './limits.ts';
export type { AgentDeps } from './loop/deps.ts';
export type { OutsideItem } from './tools/citable.ts';
export {
  type ActionTool,
  defineActionTool,
  defineReadTool,
  type ReadTool,
  type TerminalTool,
  type Tool,
  type ToolContext,
  type ToolOutput,
} from './tools/definition.ts';
export { TOOLS, toolsetFor } from './tools/registry.ts';
