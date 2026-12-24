import { z } from 'zod';
import { IdentityKind } from '../domain/conversation/people.ts';
import { ChannelKind } from '../domain/conversation/threads.ts';

// Any conversation memory can take in, whatever the channel: an email thread, a
// chat. Channel adapters turn their source into this. Memory never sees the source.

/** A way to recognise a person: an email address, a Telegram user id. Already normalised. */
export const Handle = z.object({ kind: IdentityKind, value: z.string().min(1) });
export type Handle = z.infer<typeof Handle>;

export const ConversationParticipant = z.object({
  name: z.string().min(1),
  handles: z.array(Handle),
});
export type ConversationParticipant = z.infer<typeof ConversationParticipant>;

export const ConversationMessage = z.object({
  /** Unique within the channel (an email Message-ID, `chat:message` in Telegram). */
  externalId: z.string().min(1),
  sender: ConversationParticipant,
  at: z.iso.datetime({ offset: true }),
  text: z.string(),
});
export type ConversationMessage = z.infer<typeof ConversationMessage>;

/** Meetings arrive as transcripts. Every other channel arrives as a conversation. */
export const ConversationChannel = ChannelKind.exclude(['meeting']);
export type ConversationChannel = z.infer<typeof ConversationChannel>;

/** A channel's own id for one message. */
export interface MessageRef {
  channel: ConversationChannel;
  externalId: string;
}

export const ConversationInput = z.object({
  channel: ConversationChannel,
  /** The thread's id inside the channel. A thread that exists grows by these messages. */
  externalId: z.string().min(1),
  title: z.string().min(1).nullable(),
  /**
   * Who could see it, besides the member it came in through (memory always adds them).
   * A sender who is not listed here never joins the audience.
   */
  audience: z.array(ConversationParticipant),
  /**
   * A group chat only shows who writes, so its audience grows: when set, everyone
   * who could see the thread before can see this too. Email names its audience in
   * full each time, so it leaves this unset.
   */
  keepEarlierAudience: z.boolean().optional(),
  /**
   * Company knowledge (what the founder told Eara about the company): everyone in
   * the workspace who can log in sees it, besides those listed.
   */
  sharedWithCompany: z.boolean().optional(),
  messages: z.array(ConversationMessage).min(1),
});
export type ConversationInput = z.infer<typeof ConversationInput>;

/** One message waiting to be processed, with the thread it belongs to. */
export const InboundMessage = z.object({
  channel: ConversationChannel,
  threadExternalId: z.string().min(1),
  title: z.string().min(1).nullable(),
  audience: z.array(ConversationParticipant),
  keepEarlierAudience: z.boolean().optional(),
  sharedWithCompany: z.boolean().optional(),
  /** Nothing more is coming in this thread: it is read now, not once it goes quiet. */
  endsThread: z.boolean().optional(),
  message: ConversationMessage,
});
export type InboundMessage = z.infer<typeof InboundMessage>;

/** A chat someone can be written to in: the channel, and its own name for the chat. */
export const ChatRef = z.object({
  channel: z.enum(['telegram', 'slack', 'discord']),
  ref: z.string().min(1),
});
export type ChatRef = z.infer<typeof ChatRef>;
