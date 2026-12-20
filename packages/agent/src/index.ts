// @eara/agent: Eara's own agent loop. A question comes in; the model picks tools step
// by step; this package runs them in the asker's scope, checks every citation against
// what the tools returned, and logs each run and step.

export { type Agent, createAgent } from './agent.ts';
export { type Answering, answerQuestion, type Question, replyToMessage } from './answering.ts';
export { LIMITS, type Limits } from './limits.ts';
export type { AgentDeps } from './loop/deps.ts';
export type { LiveItem } from './tools/citable.ts';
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
