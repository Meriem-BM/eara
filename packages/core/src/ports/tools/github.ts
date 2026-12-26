import { z } from 'zod';
import type { Scope } from '../../domain/conversation/people.ts';

// The asker's own GitHub, read live, and changed only after their yes. Nothing read there is
// stored or becomes memory.

/** `owner/name`. It becomes part of an address, where `..` would lead somewhere else. */
export const GithubRepo = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/)
  .refine((repo) => !repo.split('/').some((part) => part === '.' || part === '..'));
export type GithubRepo = z.infer<typeof GithubRepo>;

export type GithubSearch = 'issues' | 'pull_requests' | 'code';

/** Part of an issue or a pull request. Only a pull request has changes. */
export type GithubPart =
  | { kind: 'issue'; part: 'description' | 'comments' }
  | { kind: 'pull_request'; part: 'description' | 'comments' | 'reviews' | 'changes' };

export interface GithubItem {
  /** Names it within GitHub, like `acme/shop#12`. */
  id: string;
  text: string;
}

export type GithubAnswer =
  | { status: 'not_connected' }
  | { status: 'revoked' }
  | { status: 'connected'; items: GithubItem[] };

/** Sees only what both the asker and the GitHub App may see. */
export interface GithubReader {
  /** The query is in GitHub's own search language. */
  search(scope: Scope, what: GithubSearch, query: string): Promise<GithubAnswer>;
  read(
    scope: Scope,
    wanted: GithubPart & { repo: GithubRepo; number: number },
  ): Promise<GithubAnswer>;
  /** A file, or what a folder holds. From the main branch when `ref` is null. */
  file(
    scope: Scope,
    wanted: { repo: GithubRepo; path: string; ref: string | null },
  ): Promise<GithubAnswer>;
}

const IssueNumber = z.number().int().positive();

export const CreateIssue = z.object({
  kind: z.literal('create_issue'),
  repo: GithubRepo,
  title: z.string(),
  body: z.string(),
});

/** On an issue or a pull request. */
export const AddComment = z.object({
  kind: z.literal('comment'),
  repo: GithubRepo,
  number: IssueNumber,
  body: z.string(),
});

export const CloseIssue = z.object({
  kind: z.literal('close_issue'),
  repo: GithubRepo,
  number: IssueNumber,
  reason: z.enum(['completed', 'not_planned']),
});

/** Exactly what the asker said yes to. */
export const GithubChange = z.discriminatedUnion('kind', [CreateIssue, AddComment, CloseIssue]);
export type GithubChange = z.infer<typeof GithubChange>;

type NoAccess = { status: 'not_connected' | 'revoked' };

/** What a change would touch, as it is now. */
export type GithubPlace =
  | NoAccess
  /** It doesn't exist, or they can't see it. */
  | { status: 'missing' }
  | { status: 'found'; isPublic: boolean; issue: GithubIssue | null };

export interface GithubIssue {
  title: string;
  isOpen: boolean;
  isPullRequest: boolean;
}

export type GithubChanged =
  | NoAccess
  /** GitHub said no, so nothing changed. */
  | { status: 'refused' }
  | { status: 'done'; url: string };

/** Changes GitHub as the asker. */
export interface GithubWriter {
  /** The repository, and the issue or pull request when there is a number. */
  look(scope: Scope, repo: GithubRepo, number: number | null): Promise<GithubPlace>;
  /** Sent once. `unavailable` means nobody knows whether it went through. */
  make(scope: Scope, change: GithubChange): Promise<GithubChanged>;
  /** The link to a change made since then, or null when it was not made. */
  find(scope: Scope, change: GithubChange, since: Date): Promise<string | null>;
}
