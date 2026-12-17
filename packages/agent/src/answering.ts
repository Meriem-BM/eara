import { type AgentRequest, type Answer, type AssistantStore, identityOf } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { Agent } from './agent.ts';

/** Who answers: the agent once it's switched on (ASK_ENGINE=agent), else ask's fixed pipeline. */
export interface Answering {
  read: MemoryReader;
  agent: Agent | null;
  /** The hired assistant the agent speaks as; null leaves it unnamed. */
  assistants: AssistantStore | null;
}

/** Where a question came from and what it is; whether it may go unanswered is each function's. */
export type Question = Omit<AgentRequest, 'allowNoReply' | 'assistant'>;

/** A question that always gets an answer (or "I don't know"): /ask, a chat command. */
export async function answerQuestion(answering: Answering, question: Question): Promise<Answer> {
  if (answering.agent !== null) {
    return answering.agent.run(await withIdentity(answering, question, false));
  }
  return answering.read.ask(
    question.scope,
    {
      question: question.question,
      ...(question.asOf === undefined ? {} : { asOf: question.asOf }),
    },
    question.origin,
  );
}

/**
 * A message that may only be a note for memory: the agent answers it or decides
 * there is nothing to say (null). Without the agent, only commands get answers.
 */
export async function replyToMessage(
  answering: Answering,
  message: Question,
): Promise<Answer | null> {
  if (answering.agent === null) return null;
  const reply = await answering.agent.run(await withIdentity(answering, message, true));
  return reply.noReply ? null : reply;
}

async function withIdentity(
  answering: Answering,
  question: Question,
  allowNoReply: boolean,
): Promise<AgentRequest> {
  const assistant =
    answering.assistants === null
      ? undefined
      : identityOf(await answering.assistants.get(question.scope));
  return { ...question, allowNoReply, ...(assistant === undefined ? {} : { assistant }) };
}
