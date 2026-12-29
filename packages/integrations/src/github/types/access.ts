import type { Clock, ToolAccess, ToolConnectionStore } from '@eara/core';

export interface GithubAccessDeps {
  connections: ToolConnectionStore;
  /** Gives null when GitHub refuses the refresh token. */
  signIn: { renew(refreshToken: string): Promise<ToolAccess | null> };
  clock: Clock;
}

export type WithAccess<T> =
  { status: 'not_connected' | 'revoked' } | { status: 'connected'; value: T };
