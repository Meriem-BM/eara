import { z } from 'zod';

import type { AssistantIdentity } from '../domain/assistant/profile.ts';
import type { Scope } from '../domain/conversation/people.ts';
import { Answer } from './ask.ts';

// Talking to Eara's agent: a question from some surface in, a checked reply out.

/** Sets the agent's limits and tools: a chat waits a few seconds, an email can wait longer. */
export type AgentSurface = 'chat' | 'email';

/** Where the request came from; saved on the run. */
export type AgentOrigin =
  | 'api'
  | 'cli'
  | 'telegram'
  | 'slack'
  | 'discord'
  | 'email'
  | 'briefing'
  | 'eval';

export interface AgentRequest {
  scope: Scope;
  surface: AgentSurface;
  origin: AgentOrigin;
  /** The chat or thread the question came from; follow-ups are read from it. */
  channelRef: string | null;
  question: string;
  asOf?: Date;
  /** Chat 1:1 only: the agent may decide the message is a note that needs no reply. */
  allowNoReply: boolean;
  /** Who it speaks as; Eara, the team's assistant, when not given. */
  assistant?: AssistantIdentity;
}

/** An answer with its receipts, the run that produced it, and whether to say anything. */
export const AgentReply = Answer.extend({
  runId: z.uuid(),
  noReply: z.boolean(),
});
export type AgentReply = z.infer<typeof AgentReply>;
