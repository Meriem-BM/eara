import { createHmac, hkdfSync } from 'node:crypto';
import { readState } from '@eara/connect';
import { EaraError, type Scope } from '@eara/core';

// Connecting Slack, Google or GitHub sends the member away and back. The state they come back
// with is signed, so a connection finishes only for whoever started it.

/** The key that signs it, derived from the one that seals tokens: neither passes for the other. */
export const stateKeyFrom = (tokenKey: Buffer, purpose: string): Buffer =>
  Buffer.from(hkdfSync('sha256', tokenKey, '', purpose, 32));

/**
 * The secret that proves to the other side that whoever finishes also started. It's worked out
 * from the state again when they come back, so it's never stored or sent to the browser.
 */
export const verifierOf = (state: string, key: Buffer): string =>
  createHmac('sha256', key).update(`verifier:${state}`).digest('base64url');

/** Throws unless this member started it, a short while ago. */
export function requireOwnState(state: string, scope: Scope, key: Buffer, now: Date): void {
  const startedBy = readState(state, key, now);
  if (startedBy?.workspaceId !== scope.workspaceId || startedBy.personId !== scope.personId) {
    throw new EaraError('forbidden', 'This was started by someone else, or too long ago');
  }
}
