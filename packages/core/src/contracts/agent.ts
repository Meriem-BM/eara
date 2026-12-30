import { z } from 'zod';
import type { AssistantIdentity } from '../domain/assistant.ts';
import type { Scope } from '../domain/conversation/people.ts';
import type { Answer } from './ask.ts';
import type { MessageRef } from './conversation.ts';

// Talking to Eara's agent: a question from some surface in, a checked reply out.

/**
 * Sets the agent's limits and tools: a chat waits a few seconds, an email can wait longer, and a
 * live meeting goes on while the agent works.
 */
export type AgentSurface = 'chat' | 'email' | 'voice';

/** Where the request came from, saved on the run. */
export const AgentOrigin = z.enum([
  'api',
  'cli',
  'telegram',
  'slack',
  'discord',
  'email',
  'voice',
  'briefing',
  /** Eara wrote the follow-up to a call without being asked. */
  'follow_up',
  'eval',
]);
export type AgentOrigin = z.infer<typeof AgentOrigin>;

/** GET /conversations: what the asker last asked and was told, anywhere, newest first. */
export const RecentConversations = z.array(
  z.object({
    question: z.string(),
    answer: z.string(),
    origin: AgentOrigin,
    at: z.iso.datetime(),
  }),
);
export type RecentConversations = z.infer<typeof RecentConversations>;

/**
 * How a run ended. `unavailable`: a source it needed was out of reach. `declined`: the asker said
 * no. The two `needs_` ones wait for the asker, and `escalated` hands the request back.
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
  // Only runs from when a note got no answer.
  'no_reply',
]);
export type AgentOutcome = z.infer<typeof AgentOutcome>;

/** Where the conversation is happening, so the reply fits it. */
export interface ConversationPlace {
  /** `direct` is a chat with the asker alone, `group` one that others read too. */
  kind: 'direct' | 'group' | 'email' | 'app';
  /** The channel or group ("#general"), or the email's subject. Null when it has none. */
  name: string | null;
}

/** A message in the chat, as everyone there saw it. */
export interface ChatLine {
  speaker: string;
  text: string;
  at: Date;
  /** Written by the assistant itself or another app, so it is nobody's word. */
  fromApp?: true;
}

/** What a channel knows about the conversation a question came from. */
export interface ChatContext {
  /** The chat or thread. Follow-ups are read from it. */
  channelRef: string;
  place: ConversationPlace;
  recentMessages: readonly ChatLine[];
  /**
   * The reply goes somewhere else (a direct message), so the asker's next message there
   * isn't in this conversation: the agent doesn't ask them anything back.
   */
  repliesElsewhere?: boolean;
  /** The message itself, as memory keeps it: one that asks to forget isn't remembered. */
  message?: MessageRef;
}

/** The live meeting a request came from. */
export interface MeetingAskedIn {
  /**
   * The start of every `channelRef` used while the same people are in the room. Someone who
   * joins starts a new one, so they never hear what was noted before they came.
   */
  roomRef: string;
  title: string;
}

export interface AgentRequest {
  scope: Scope;
  surface: AgentSurface;
  origin: AgentOrigin;
  /** The chat or thread the question came from. Follow-ups are read from it. */
  channelRef: string | null;
  question: string;
  asOf?: Date;
  /** Who it speaks as. Eara, the team's assistant, when not given. */
  assistant?: AssistantIdentity;
  /** Where it is being talked to. Unknown when not given. */
  place?: ConversationPlace;
  /**
   * The latest messages in this chat, oldest first, read live from the channel. Only
   * what everyone the reply goes to already saw there, so nothing is widened.
   */
  recentMessages?: readonly ChatLine[];
  /** See `ChatContext.repliesElsewhere`. */
  repliesElsewhere?: boolean;
  /** Only when it was asked out loud in a meeting. */
  meeting?: MeetingAskedIn;
  /** Stops the run when its answer is no longer wanted. */
  signal?: AbortSignal;
  /**
   * Called just before a change is made without asking first, like saving a note. A stop that comes
   * later is too late for it.
   */
  onChange?(): void;
  /** See `ChatContext.message`. */
  message?: MessageRef;
  /**
   * Set by a caller that may send the same request again (a retried job): the same key
   * resumes that run instead of starting over.
   */
  requestKey?: string;
  /**
   * Eara asks this itself, for the person. It never answers what a paused run in the same chat
   * waits for.
   */
  startsNew?: boolean;
  /**
   * For work nobody is there to stop: nothing changes without a yes. Saved with the run, so it still
   * holds when the person replies.
   */
  asksFirst?: boolean;
}

/** An answer with its receipts, the run that produced it, and how it ended. */
export interface AgentReply extends Answer {
  runId: string;
  outcome: AgentOutcome;
}
