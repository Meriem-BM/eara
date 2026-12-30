import { z } from 'zod';

export const CreatedBot = z.looseObject({ id: z.string().min(1) });

export const BotList = z.looseObject({ results: z.array(CreatedBot) });

export const BotTimes = z.looseObject({
  next: z.string().nullable(),
  results: z.array(
    z.looseObject({
      status_changes: z.array(
        z.looseObject({ code: z.string(), created_at: z.iso.datetime({ offset: true }) }),
      ),
    }),
  ),
});

const Recording = z.looseObject({
  media_shortcuts: z
    .looseObject({
      transcript: z
        .looseObject({ data: z.looseObject({ download_url: z.url() }) })
        .nullable()
        .optional(),
      participant_events: z
        .looseObject({ data: z.looseObject({ participants_download_url: z.url() }) })
        .nullable()
        .optional(),
    })
    .optional(),
});

export const RecordedBot = CreatedBot.extend({ recordings: z.array(Recording).optional() });
