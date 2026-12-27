import {
  type AgentReply,
  type AgentRequest,
  type Answer,
  type AssistantStore,
  identityOf,
} from '@eara/core';
import type { AgentDeps } from './loop/deps.ts';
import { runAgent } from './loop/run.ts';

// The agent, and how to ask it something.

export interface Agent {
  run(request: AgentRequest): Promise<AgentReply>;
}

/** The agent, and who it speaks as in each company. */
export interface Answering {
  agent: Agent;
  assistants: AssistantStore;
}

/** What is asked, and where it came from. */
export type Question = Omit<AgentRequest, 'assistant'>;

export function createAgent(deps: AgentDeps): Agent {
  return { run: (request) => runAgent(deps, request) };
}

/** Always gets an answer, even if it is "I don't know". */
export async function answerQuestion(
  { agent, assistants }: Answering,
  question: Question,
): Promise<Answer> {
  const assistant = identityOf(await assistants.get(question.scope));
  return agent.run({ ...question, assistant });
}
