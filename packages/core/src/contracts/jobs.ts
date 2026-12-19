import { z } from 'zod';
import { Scope } from '../domain/conversation/people.ts';

/**
 * Work handed to the worker, and what each job carries. Adding one: describe it here,
 * then write its handler in the worker.
 */
export const JOBS = {
  /** An email Resend received for an assistant: read and handled by its id. */
  assistant_email: z.object({ emailId: z.string().min(1) }),

  /** What a Telegram chat gets back: fixed text, or an answer to what the member wrote. */
  telegram_reply: z.union([
    z.object({ chatId: z.string().min(1), text: z.string().min(1) }),
    z.object({
      chatId: z.string().min(1),
      ask: z.object({
        scope: Scope,
        text: z.string().min(1),
        /** An /ask always gets an answer; a plain message may be only a note. */
        command: z.boolean(),
      }),
    }),
  ]),

  /** A message someone wrote where Eara is in Slack: remembered, and answered when asked. */
  slack_message: z.object({
    teamId: z.string().min(1),
    channel: z.string().min(1),
    /** A direct message ("im"), or a channel, private channel or group DM. */
    channelType: z.enum(['im', 'channel', 'group', 'mpim']),
    user: z.string().min(1),
    text: z.string().min(1),
    ts: z.string().min(1),
    /** The thread it was written in; null for a message in the channel itself. */
    threadTs: z.string().nullable(),
  }),

  /** A message someone wrote where Eara is in Discord: remembered, and answered when asked. */
  discord_message: z.object({
    messageId: z.string().min(1),
    channelId: z.string().min(1),
    /** The server; null for a direct message. */
    guildId: z.string().nullable(),
    author: z.object({ id: z.string().min(1), name: z.string().min(1) }),
    /** Without the mention of Eara. */
    text: z.string().min(1),
    at: z.iso.datetime(),
    mentionsEara: z.boolean(),
  }),

  /** A meeting Recall finished recording, ingested in the name of who brought the bot. */
  meeting_transcript: z.object({
    botId: z.string().min(1),
    scope: Scope,
    title: z.string().min(1),
    startedAt: z.iso.datetime({ offset: true }),
    seriesKey: z.string().nullable(),
  }),

  /** The founder's briefing for one local day. */
  briefing: z.object({ scope: Scope, chatId: z.string().min(1), localDate: z.iso.date() }),

  /**
   * A 👍 or 👎 on a message Eara sent (`ref`, as saved on its run). Who reacted is matched
   * to a member here; only the person the reply answered can rate it.
   */
  reply_reaction: z.discriminatedUnion('channel', [
    z.object({
      channel: z.literal('slack'),
      teamId: z.string().min(1),
      user: z.string().min(1),
      ref: z.string().min(1),
      helpful: z.boolean(),
    }),
    /** Only from a private chat, whose one person is the connection's owner. */
    z.object({
      channel: z.literal('telegram'),
      chatId: z.string().min(1),
      ref: z.string().min(1),
      helpful: z.boolean(),
    }),
    /** Only from a direct message, whose one person is the connection's owner. */
    z.object({
      channel: z.literal('discord'),
      channelId: z.string().min(1),
      ref: z.string().min(1),
      helpful: z.boolean(),
    }),
  ]),

  /** Someone joined: company knowledge written before they did is shared with them. */
  share_company_knowledge: z.object({ workspaceId: z.uuid(), personId: z.uuid() }),
};

export const JobKind = z.object(JOBS).keyof();
export type JobKind = z.infer<typeof JobKind>;

export type JobPayload<K extends JobKind> = z.infer<(typeof JOBS)[K]>;
export type TelegramReplyJob = JobPayload<'telegram_reply'>;
export type SlackMessageJob = JobPayload<'slack_message'>;
export type DiscordMessageJob = JobPayload<'discord_message'>;
export type ReplyReactionJob = JobPayload<'reply_reaction'>;
