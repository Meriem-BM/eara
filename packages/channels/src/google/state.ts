import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

// The sign-in's `state`: who started connecting their calendar, signed, so Google's
// redirect can only finish a connection for that same person, within ten minutes.

const TTL_MS = 10 * 60_000;
const Payload = z.object({ w: z.string(), p: z.string(), exp: z.number() });

export interface StateSubject {
  workspaceId: string;
  personId: string;
}

const mac = (payload: string, key: Buffer) =>
  createHmac('sha256', key).update(payload).digest('base64url');

export function signState(subject: StateSubject, key: Buffer, now: Date): string {
  const payload = Buffer.from(
    JSON.stringify({ w: subject.workspaceId, p: subject.personId, exp: now.getTime() + TTL_MS }),
  ).toString('base64url');
  return `${payload}.${mac(payload, key)}`;
}

/** Who started it; null if changed, signed with another key, or expired. */
export function readState(state: string, key: Buffer, now: Date): StateSubject | null {
  const [payload, signature] = state.split('.');
  if (payload === undefined || signature === undefined) return null;
  const expected = Buffer.from(mac(payload, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const parsed = Payload.safeParse(decoded);
  if (!parsed.success || parsed.data.exp < now.getTime()) return null;
  return { workspaceId: parsed.data.w, personId: parsed.data.p };
}
