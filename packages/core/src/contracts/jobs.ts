import { z } from 'zod';
import { Scope } from '../domain/conversation/people.ts';

// Work a webhook hands to the worker. Each payload is parsed when the job is
// claimed: it comes back from the database as JSON.

export const JobKind = z.enum([
  'assistant_email',
  'telegram_reply',
  'meeting_transcript',
  'briefing',
  'share_company_knowledge',
]);
export type JobKind = z.infer<typeof JobKind>;

/** An email Resend received for an assistant: read and handled by its id. */
export const AssistantEmailJob = z.object({ emailId: z.string().min(1) });
export type AssistantEmailJob = z.infer<typeof AssistantEmailJob>;

/** What a Telegram chat gets back: fixed text, or an answer to what the member wrote. */
export const TelegramReplyJob = z.union([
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
]);
export type TelegramReplyJob = z.infer<typeof TelegramReplyJob>;

/** A meeting Recall finished recording, ingested in the name of who brought the bot. */
export const MeetingTranscriptJob = z.object({
  botId: z.string().min(1),
  scope: Scope,
  title: z.string().min(1),
  startedAt: z.iso.datetime({ offset: true }),
  seriesKey: z.string().nullable(),
});
export type MeetingTranscriptJob = z.infer<typeof MeetingTranscriptJob>;

/** The founder's briefing for one local day. */
export const BriefingJob = z.object({
  scope: Scope,
  chatId: z.string().min(1),
  localDate: z.iso.date(),
});
export type BriefingJob = z.infer<typeof BriefingJob>;

/** Someone joined: company knowledge written before they did is shared with them. */
export const ShareCompanyKnowledgeJob = z.object({ workspaceId: z.uuid(), personId: z.uuid() });
export type ShareCompanyKnowledgeJob = z.infer<typeof ShareCompanyKnowledgeJob>;
