import type { Scope } from '@eara/core';
import { z } from 'zod';
import { openToken, signToken } from '../common/utils/signed-token.ts';

// The sign-in's `state`: who started connecting their calendar, signed, so Google's
// redirect can only finish a connection for that same person, within ten minutes.

const TTL_MS = 10 * 60_000;
const Claims = z.object({ w: z.string(), p: z.string(), exp: z.number() });

export const signState = ({ workspaceId, personId }: Scope, key: Buffer, now: Date): string =>
  signToken({ w: workspaceId, p: personId, exp: now.getTime() + TTL_MS }, key);

/** Who started it; null if changed, signed with another key, or expired. */
export function readState(state: string, key: Buffer, now: Date): Scope | null {
  const claims = Claims.safeParse(openToken(state, key));
  if (!claims.success || claims.data.exp < now.getTime()) return null;
  return { workspaceId: claims.data.w, personId: claims.data.p };
}
