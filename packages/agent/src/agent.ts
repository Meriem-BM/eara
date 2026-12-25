import {
  type AgentReply,
  type AgentRequest,
  type Answer,
  type AssistantStore,
  identityOf,
} from '@eara/core';
import type { AgentDeps } from './loop/deps.ts';
import { runAgent } from './loop/run.ts';

// The agent, and the two ways to use it: ask a question, or send a message that may need no
// reply.

export interface Agent {
  run(request: AgentRequest): Promise<AgentReply>;
}

/** The agent, and who it speaks as in each company. */
export interface Answering {
  agent: Agent;
  assistants: AssistantStore;
}

/** What is asked and where it came from. Each function below decides if it may go unanswered. */
export type Question = Omit<AgentRequest, 'allowNoReply' | 'assistant'>;

export function createAgent(deps: AgentDeps): Agent {
  return { run: (request) => runAgent(deps, request) };
}

/** Always gets an answer, even if it is "I don't know". Used for /ask, mentions and emails. */
export async function answerQuestion(
  { agent, assistants }: Answering,
  question: Question,
): Promise<Answer> {
  return agent.run(await asAssistant(assistants, question, false));
}

/** The message may only be a note to remember. Returns null when there is nothing to say. */
export async function replyToMessage(
  { agent, assistants }: Answering,
  message: Question,
): Promise<Answer | null> {
  const reply = await agent.run(await asAssistant(assistants, message, true));
  return reply.noReply ? null : reply;
}

async function asAssistant(
  assistants: AssistantStore,
  question: Question,
  allowNoReply: boolean,
): Promise<AgentRequest> {
  const assistant = identityOf(await assistants.get(question.scope));
  return { ...question, allowNoReply, assistant };
}
