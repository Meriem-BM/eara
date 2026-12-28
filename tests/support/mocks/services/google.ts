import { EaraError } from '@eara/core';
import type { GoogleClient } from '@eara/integrations';

/** Google, faked at the client: what the sign-in returns, and what was revoked. */
const revoked: string[] = [];
export const calendar = {
  key: Buffer.alloc(32, 7),
  stateKey: Buffer.alloc(32, 9),
  revoked,
  /** Revoking at Google fails (it's down). */
  revokeFails: false,
  /** Whether the person lets Eara add events, not only read them. */
  canWrite: true,
  google: {
    authUrl: (state: string) => `https://accounts.google.test/auth?state=${state}`,
    exchange: async (
      code: string,
    ): Promise<{ refreshToken: string; email: string; canWrite: boolean }> => ({
      refreshToken: `refresh-${code}`,
      email: 'sara@gmail.test',
      canWrite: calendar.canWrite,
    }),
    accessToken: async (refreshToken: string) => `access-${refreshToken}`,
    revoke: async (refreshToken: string) => {
      if (calendar.revokeFails) throw new EaraError('channel_unavailable', 'Google is down');
      revoked.push(refreshToken);
    },
    events: async () => [],
    insertEvent: async () => {
      throw new Error('not in these tests');
    },
    eventById: async () => null,
  } satisfies GoogleClient,
  reset() {
    revoked.length = 0;
    this.revokeFails = false;
    this.canWrite = true;
  },
};
