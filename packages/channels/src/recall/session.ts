import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

// The bot opens our page and streams events to our socket. Both URLs carry this
// signed session, so the voice worker knows whose meeting it is and in which
// workspace, and nobody else can open a session in a member's name.

export const MeetingSession = z.object({
  workspaceId: z.uuid(),
  joinerId: z.uuid(),
  title: z.string().min(1),
  seriesKey: z.string().min(1).nullable(),
  /** Unix seconds; a meeting session lasts the day it was started. */
  expiresAt: z.number().int(),
});
export type MeetingSession = z.infer<typeof MeetingSession>;

const TTL_SECONDS = 24 * 60 * 60;

const mac = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url');

export function signMeetingSession(
  session: Omit<MeetingSession, 'expiresAt'>,
  secret: string,
  now: Date,
): string {
  const payload = Buffer.from(
    JSON.stringify({ ...session, expiresAt: Math.floor(now.getTime() / 1000) + TTL_SECONDS }),
  ).toString('base64url');
  return `${payload}.${mac(payload, secret)}`;
}

/** The session, or null if it was changed, signed with another secret or expired. */
export function verifyMeetingSession(
  token: string,
  secret: string,
  now: Date,
): MeetingSession | null {
  const [payload, signature, ...rest] = token.split('.');
  if (payload === undefined || signature === undefined || rest.length > 0) return null;
  const expected = Buffer.from(mac(payload, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const session = MeetingSession.safeParse(json);
  if (!session.success || session.data.expiresAt < Math.floor(now.getTime() / 1000)) return null;
  return session.data;
}
