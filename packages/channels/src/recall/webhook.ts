import { z } from 'zod';

/** What we put on the bot when it joins, and read back when the meeting is done. */
export const MeetingMetadata = z.object({
  workspace_id: z.uuid(),
  joiner_id: z.uuid(),
  title: z.string().min(1),
  series_key: z.string().min(1).optional(),
  started_at: z.iso.datetime({ offset: true }),
});
export type MeetingMetadata = z.infer<typeof MeetingMetadata>;

const TranscriptDone = z.looseObject({
  event: z.literal('transcript.done'),
  data: z.looseObject({
    bot: z.looseObject({ id: z.string().min(1), metadata: MeetingMetadata }),
  }),
});

/** The bot whose final transcript is ready, with its metadata; null for any other event. */
export function transcriptReady(json: unknown): { botId: string; meeting: MeetingMetadata } | null {
  const parsed = TranscriptDone.safeParse(json);
  return parsed.success
    ? { botId: parsed.data.data.bot.id, meeting: parsed.data.data.bot.metadata }
    : null;
}
