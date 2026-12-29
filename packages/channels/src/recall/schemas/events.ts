import { z } from 'zod';
import { Participant, Word } from './transcript.ts';

export const Envelope = z.looseObject({
  event: z.string(),
  data: z.looseObject({ data: z.unknown() }),
});

export const Line = z.looseObject({ participant: Participant, words: z.array(Word).min(1) });

export const Presence = z.looseObject({
  participant: Participant,
  timestamp: z.looseObject({
    absolute: z.iso.datetime({ offset: true }),
    /** Seconds from the start of the recording. */
    relative: z.number(),
  }),
});

export const BotOf = z.looseObject({
  data: z.looseObject({ bot: z.looseObject({ id: z.string().min(1) }) }),
});

/** What we put on the bot when it joins, and read back when the meeting is done. */
export const MeetingMetadata = z.object({
  workspace_id: z.uuid(),
  joiner_id: z.uuid(),
  title: z.string().min(1),
  series_key: z.string().min(1).optional(),
  started_at: z.iso.datetime({ offset: true }),
});

export type MeetingMetadata = z.infer<typeof MeetingMetadata>;

export const TranscriptDone = z.looseObject({
  event: z.literal('transcript.done'),
  data: z.looseObject({
    bot: z.looseObject({ id: z.string().min(1), metadata: MeetingMetadata }),
  }),
});

export const BotLeft = z.looseObject({
  event: z.enum(['bot.call_ended', 'bot.fatal']),
  data: z.looseObject({
    data: z.looseObject({ sub_code: z.string().nullable() }),
    bot: z.looseObject({ id: z.string().min(1), metadata: MeetingMetadata }),
  }),
});
