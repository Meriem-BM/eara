import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

// Recall signs each webhook: HMAC-SHA256 over "<id>.<timestamp>.<raw body>", keyed with
// the workspace secret (base64 after "whsec_"), sent as one or more "v1,<base64>".

/** An old message replayed later is refused. */
const TOLERANCE_SECONDS = 5 * 60;

export interface WebhookHeaders {
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
}

export function verifyRecallWebhook(
  headers: WebhookHeaders,
  rawBody: string,
  secret: string,
  now: Date,
): boolean {
  const { id, timestamp, signature } = headers;
  if (id === undefined || timestamp === undefined || signature === undefined) return false;
  const sentAt = Number(timestamp);
  if (!Number.isInteger(sentAt) || Math.abs(now.getTime() / 1000 - sentAt) > TOLERANCE_SECONDS) {
    return false;
  }
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();
  return signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',');
    if (version !== 'v1' || value === undefined) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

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
