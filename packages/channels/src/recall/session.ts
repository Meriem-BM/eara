import { z } from 'zod';
import { openToken, signToken } from '../common/utils/signed-token.ts';

// The bot opens our page and streams events to our socket. Both URLs carry this
// signed session, so the voice worker knows whose meeting it is and in which
// workspace, and nobody else can open a session in a member's name.

const MeetingSession = z.object({
  workspaceId: z.uuid(),
  joinerId: z.uuid(),
  title: z.string().min(1),
  seriesKey: z.string().min(1).nullable(),
  /** Unix seconds; a meeting session lasts the day it was started. */
  expiresAt: z.number().int(),
});
export type MeetingSession = z.infer<typeof MeetingSession>;

const TTL_SECONDS = 24 * 60 * 60;
const secondsOf = (time: Date) => Math.floor(time.getTime() / 1000);

export const signMeetingSession = (
  session: Omit<MeetingSession, 'expiresAt'>,
  secret: string,
  now: Date,
): string => signToken({ ...session, expiresAt: secondsOf(now) + TTL_SECONDS }, secret);

/** The session, or null if it was changed, signed with another secret or expired. */
export function verifyMeetingSession(
  token: string,
  secret: string,
  now: Date,
): MeetingSession | null {
  const session = MeetingSession.safeParse(openToken(token, secret));
  return session.success && session.data.expiresAt >= secondsOf(now) ? session.data : null;
}
