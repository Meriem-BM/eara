import { z } from 'zod';
import { Scope } from '../domain/conversation/people.ts';
import { ChatRef } from './conversation.ts';
import { PersonHere } from './person-here.ts';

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
        /** The message as memory keeps it. None for a command, which isn't kept. */
        messageId: z.string().min(1).optional(),
        /** The group it was asked in, told once the answer went out privately. */
        askedIn: z.string().min(1).optional(),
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
    /** The thread it was written in. Null for a message in the channel itself. */
    threadTs: z.string().nullable(),
  }),

  /** Someone added Eara to their Slack: greet them there. */
  slack_welcome: z.object({ teamId: z.string().min(1), user: z.string().min(1) }),

  /** A message someone wrote where Eara is in Discord: remembered, and answered when asked. */
  discord_message: z.object({
    messageId: z.string().min(1),
    channelId: z.string().min(1),
    /** The server. Null for a direct message. */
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

  /** A meeting Eara was sent to and never got into. */
  meeting_missed: z.object({
    /** Its booking's name when no bot was sent. */
    botId: z.string().min(1),
    scope: Scope,
    title: z.string().min(1),
    reason: z.enum(['not_let_in', 'could_not_join', 'no_time_left']),
  }),

  /** A message someone in a meeting asked Eara to send a teammate, and said yes to. */
  teammate_message: z.object({
    /** Who asked. */
    scope: Scope,
    to: z.uuid(),
    text: z.string().min(1),
    meeting: z.string().min(1),
  }),

  /** Names alone prove nothing in a live call: whoever brought Eara is asked who is there. */
  confirm_people: z.object({
    /** Whoever brought Eara. */
    scope: Scope,
    /** The operation their yes or no is saved on, which the call waits for. */
    operationId: z.uuid(),
    botId: z.string().min(1),
    title: z.string().min(1),
    people: z.array(PersonHere).min(1),
  }),

  /** A meeting ended: everyone who had something noted in it gets their own `personal_notes`. */
  meeting_notes: z.object({
    botId: z.string().min(1),
    scope: Scope,
    title: z.string().min(1),
    endedAt: z.iso.datetime(),
  }),

  /** What one person asked Eara to note in a meeting: told privately, then done where it can be. */
  personal_notes: z.object({ botId: z.string().min(1), scope: Scope, title: z.string().min(1) }),

  /** A call is in memory: whoever sent Eara gets a follow-up to send, if someone outside was there. */
  follow_up: z.object({ scope: Scope, threadId: z.uuid() }),

  /** The founder's briefing for one local day. */
  briefing: z.object({ scope: Scope, chatId: z.string().min(1), localDate: z.iso.date() }),

  /**
   * A 👍 or 👎 on a message Eara sent (`ref`, as saved on its run). Who reacted is matched
   * to a member here. Only the person the reply answered can rate it.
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

  /** Someone's own data, emailed to their sign-in address: they asked, or were removed. */
  personal_export: z.object({
    scope: Scope,
    email: z.email(),
    removed: z.boolean(),
    /** Where whoever asked is told if it can't be sent. Null when nobody is to be. */
    askedIn: ChatRef.nullable(),
  }),

  /** The owner invited someone to their company, by email. */
  team_invitation: z.object({
    scope: Scope,
    email: z.email(),
    /** The company's invite link: its code, and when that stops working. */
    code: z.string().min(1),
    expiresAt: z.iso.datetime(),
  }),

  /** Someone joined: company knowledge written before they did is shared with them. */
  share_company_knowledge: z.object({ workspaceId: z.uuid(), personId: z.uuid() }),
};

export const JobKind = z.object(JOBS).keyof();
export type JobKind = z.infer<typeof JobKind>;

export type JobPayload<K extends JobKind> = z.infer<(typeof JOBS)[K]>;
export type TelegramReplyJob = JobPayload<'telegram_reply'>;
export type SlackMessageJob = JobPayload<'slack_message'>;
export type SlackWelcomeJob = JobPayload<'slack_welcome'>;
export type DiscordMessageJob = JobPayload<'discord_message'>;
export type ReplyReactionJob = JobPayload<'reply_reaction'>;

/** What a job of any kind is: its kind, and what that kind carries. */
export type JobContent = { [K in JobKind]: { kind: K; payload: JobPayload<K> } }[JobKind];

/**
 * Which queue a job waits in. Someone waiting in a chat never waits behind an email or a meeting.
 * What one person writes in one conversation is handled in order, one message at a time.
 */
export type JobLane =
  { queue: 'chat'; conversation: string } | { queue: 'background'; conversation: null };

const chat = (...ids: Array<string | null>): JobLane => ({
  queue: 'chat',
  conversation: ids.filter((id) => id !== null).join(':'),
});

export function laneOf(job: JobContent): JobLane {
  switch (job.kind) {
    case 'telegram_reply':
      return chat('telegram', job.payload.chatId);
    case 'slack_message': {
      const { teamId, channel, threadTs, user } = job.payload;
      return chat('slack', teamId, channel, threadTs, user);
    }
    case 'slack_welcome':
      return chat('slack', job.payload.teamId, job.payload.user);
    case 'discord_message':
      return chat('discord', job.payload.channelId, job.payload.author.id);
    case 'confirm_people':
      return chat('confirm', job.payload.scope.personId);
    case 'reply_reaction':
    case 'assistant_email':
    case 'meeting_transcript':
    case 'meeting_missed':
    case 'teammate_message':
    case 'meeting_notes':
    case 'personal_notes':
    case 'follow_up':
    case 'briefing':
    case 'personal_export':
    case 'team_invitation':
    case 'share_company_knowledge':
      return { queue: 'background', conversation: null };
  }
}
