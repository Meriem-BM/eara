import { z } from 'zod';

// Connecting a member's GitHub, as the web app sees it.

const GithubAccount = z.object({
  account: z.string(),
  status: z.enum(['active', 'revoked']),
});

export const GithubStatus = z.object({
  github: GithubAccount.nullable(),
  /** Where they choose which repositories Eara may see. */
  repositoriesUrl: z.url(),
});
export type GithubStatus = z.infer<typeof GithubStatus>;

export const GithubConnected = z.object({ account: z.string() });
export type GithubConnected = z.infer<typeof GithubConnected>;
