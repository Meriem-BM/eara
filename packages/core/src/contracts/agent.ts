import { z } from 'zod';

import type { AssistantIdentity } from '../domain/assistant/profile.ts';
import type { Scope } from '../domain/conversation/people.ts';
import { Answer } from './ask.ts';

// Talking to Eara's agent: a question from some surface in, a checked reply out.

/** Sets the agent's limits and tools: a chat waits a few seconds, an email can wait longer. */
export type AgentSurface = 'chat' | 'email';

/** Where the request came from; saved on the run. */
export const AgentOrigin = z.enum([
  'api',
  'cli',
  'telegram',
  'slack',
  'discord',
  'email',
  'briefing',
  'eval',
]);
export type AgentOrigin = z.infer<typeof AgentOrigin>;

/**
 * How a run ended. Answered; partly answered; nothing found to answer with; a source it
 * needed was out of reach; out of time, steps or money; waiting on the asker (a question
 * to answer, an action to approve); the asker said no; handed back to the asker; or
 * nothing to say.
 */
export const AgentOutcome = z.enum([
  'answered',
  'partial',
  'insufficient_evidence',
  'unavailable',
  'budget_exhausted',
  'needs_clarification',
  'needs_approval',
  'declined',
  'escalated',
  'no_reply',
]);
export type AgentOutcome = z.infer<typeof AgentOutcome>;

/** Where the conversation is happening, so the reply fits it. */
export interface ConversationPlace {
  /** A chat with the asker alone; a channel or group others read; an email thread; the web app. */
  kind: 'direct' | 'group' | 'email' | 'app';
  /** The channel or group ("#general"), or the email's subject; null when it has none. */
  name: string | null;
}

/** A message in the chat, as everyone there saw it. */
export interface ChatLine {
  speaker: string;
  text: string;
  at: Date;
}

/** What a channel knows about the conversation a question came from. */
export interface ChatContext {
  /** The chat or thread; follow-ups are read from it. */
  channelRef: string;
  place: ConversationPlace;
  recentMessages: readonly ChatLine[];
  /**
   * The reply goes somewhere else (a direct message), so the asker's next message there
   * isn't in this conversation: the agent doesn't ask them anything back.
   */
  repliesElsewhere?: boolean;
}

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
  /** Where it is being talked to; unknown when not given. */
  place?: ConversationPlace;
  /**
   * The latest messages in this chat, oldest first, read live from the channel. Only
   * what everyone the reply goes to already saw there, so nothing is widened.
   */
  recentMessages?: readonly ChatLine[];
  /** See `ChatContext.repliesElsewhere`. */
  repliesElsewhere?: boolean;
  /**
   * Set by a caller that may send the same request again (a retried job): the same key
   * resumes that run instead of starting over.
   */
  requestKey?: string;
}

/** An answer with its receipts, the run that produced it, whether to say anything, and how it ended. */
export const AgentReply = Answer.extend({
  runId: z.uuid(),
  noReply: z.boolean(),
  outcome: AgentOutcome,
});
export type AgentReply = z.infer<typeof AgentReply>;
