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

  /** Someone joined: company knowledge written before they did is shared with them. */
  share_company_knowledge: z.object({ workspaceId: z.uuid(), personId: z.uuid() }),
};

export const JobKind = z.object(JOBS).keyof();
export type JobKind = z.infer<typeof JobKind>;

export type JobPayload<K extends JobKind> = z.infer<(typeof JOBS)[K]>;
export type TelegramReplyJob = JobPayload<'telegram_reply'>;
