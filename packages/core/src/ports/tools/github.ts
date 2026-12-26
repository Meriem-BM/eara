import type { Scope } from '../../domain/conversation/people.ts';

// The asker's own GitHub, read live. Nothing read there is stored or becomes memory.

/** `owner/name`. */
export type GithubRepo = string;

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
