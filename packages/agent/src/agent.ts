import type { AgentReply, AgentRequest } from '@eara/core';
import type { AgentDeps } from './loop/deps.ts';
import { runAgent } from './loop/run.ts';

export interface Agent {
  run(request: AgentRequest): Promise<AgentReply>;
}

export function createAgent(deps: AgentDeps): Agent {
  return { run: (request) => runAgent(deps, request) };
}
