import {
  type Clock,
  EaraError,
  isEaraError,
  type Scope,
  type ToolAccess,
  type ToolConnectionStore,
} from '@eara/core';

// Calling GitHub as one member. Their access lasts eight hours, and is renewed when they next
// ask something.

export const GITHUB_API = 'https://api.github.com';

export const githubHeaders = (authorization: string) => ({
  accept: 'application/vnd.github+json',
  authorization,
});

/** Renewed this long before it ends, so it can't end halfway through a request. */
const MARGIN_MS = 5 * 60_000;

export interface GithubAccessDeps {
  connections: ToolConnectionStore;
  /** Gives null when GitHub refuses the refresh token. */
  signIn: { renew(refreshToken: string): Promise<ToolAccess | null> };
  clock: Clock;
}

export type WithAccess<T> =
  | { status: 'not_connected' | 'revoked' }
  | { status: 'connected'; value: T };

/** Runs `call` with the member's own access. When GitHub refuses it, they have to reconnect. */
export async function withAccess<T>(
  { connections, signIn, clock }: GithubAccessDeps,
  scope: Scope,
  call: (accessToken: string, account: string) => Promise<T>,
): Promise<WithAccess<T>> {
  const connection = await connections.get(scope);
  if (connection === null) return { status: 'not_connected' };
  if (connection.status === 'revoked') return { status: 'revoked' };

  const fresh = ({ expiresAt }: ToolAccess) =>
    expiresAt.getTime() - clock.now().getTime() > MARGIN_MS;
  const access = fresh(connection)
    ? connection
    : await connections.renew(scope, async (current) =>
        // Another question may have renewed it while this one waited.
        fresh(current) ? current : await signIn.renew(current.refreshToken),
      );
  if (access === null) return { status: 'revoked' };

  try {
    return { status: 'connected', value: await call(access.accessToken, connection.account) };
  } catch (error) {
    if (!isEaraError(error) || error.code !== 'forbidden') throw error;
    const left = await connections.renew(scope, async (current) =>
      current.accessToken === access.accessToken ? null : current,
    );
    if (left === null) return { status: 'revoked' };
    // It was renewed while we asked, so the next try works.
    throw new EaraError('unavailable', 'GitHub is unavailable');
  }
}
