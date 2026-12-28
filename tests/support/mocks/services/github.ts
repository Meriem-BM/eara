import type { GithubSignIn } from '@eara/integrations';

/** GitHub, faked at the sign-in: each code gives its own account. */
export const github = {
  key: Buffer.alloc(32, 5),
  stateKey: Buffer.alloc(32, 6),
  revoked: [] as string[],
  signIn: {
    authUrl: (state: string, verifier: string) =>
      `https://github.test/authorize?state=${state}&verifier=${verifier}`,
    exchange: async (code: string, verifier: string) => ({
      account: `${code}-account`,
      accessToken: `access-${verifier}`,
      refreshToken: 'refresh',
      expiresAt: new Date('2026-12-08T18:00:00Z'),
    }),
    renew: async () => null,
    revoke: async (accessToken: string) => {
      github.revoked.push(accessToken);
    },
  } satisfies GithubSignIn,
};
