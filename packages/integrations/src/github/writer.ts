import { type HttpOptions, isFinal, jsonOf, request, send } from '@eara/connect';
import { EaraError, type GithubChange, type GithubIssue, type GithubWriter } from '@eara/core';
import { z } from 'zod';
import { GITHUB_API, type GithubAccessDeps, githubHeaders, withAccess } from './access.ts';

// Changes GitHub through its own API, not its MCP server: here a status code says for certain
// whether something was posted. No error carries what GitHub answered.

const REPOS = `${GITHUB_API}/repos`;

const Repository = z.object({ private: z.boolean() });
const Issue = z.object({
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  html_url: z.url(),
  created_at: z.coerce.date(),
  /** Only on a pull request, which GitHub also counts as an issue. */
  pull_request: z.unknown().optional(),
});
const Comment = z.object({
  body: z.string(),
  html_url: z.url(),
  created_at: z.coerce.date(),
  user: z.object({ login: z.string() }).nullable(),
});
const Made = z.object({ html_url: z.url() });

export function createGithubWriter(deps: GithubAccessDeps & HttpOptions): GithubWriter {
  /** What GitHub has there, or null when there is nothing they can see. Any other refusal, like a
   * rate limit, says nothing about that. */
  async function read<T>(token: string, path: string, schema: z.ZodType<T>): Promise<T | null> {
    const response = await request(deps, `${REPOS}/${path}`, {
      headers: githubHeaders(`Bearer ${token}`),
    });
    if (!isFinal(response)) throw unavailable();
    if (response.status === 401) throw refusedAccess();
    if (response.status === 404 || response.status === 410) return null;
    const parsed = schema.safeParse(await jsonOf(response));
    if (!parsed.success) throw unavailable();
    return parsed.data;
  }

  return {
    look: async (scope, repo, number) => {
      const seen = await withAccess(deps, scope, (token) =>
        Promise.all([
          read(token, repo, Repository),
          number === null ? null : read(token, `${repo}/issues/${number}`, Issue),
        ]),
      );
      if (seen.status !== 'connected') return seen;
      const [repository, issue] = seen.value;
      if (repository === null || (number !== null && issue === null)) return { status: 'missing' };
      return { status: 'found', isPublic: !repository.private, issue: issue && issueOf(issue) };
    },

    make: async (scope, change) => {
      const { method, path, body } = requestFor(change);
      const made = await withAccess(deps, scope, async (token) => {
        const response = await send(deps, `${REPOS}/${path}`, {
          method,
          headers: { ...githubHeaders(`Bearer ${token}`), 'content-type': 'application/json' },
          body: JSON.stringify(body),
          // A renamed repository redirects, and following that would read instead of post.
          redirect: 'manual',
        });
        if (!isFinal(response)) throw unavailable();
        if (response.status === 401) throw refusedAccess();
        if (!response.ok) return null;
        const parsed = Made.safeParse(await jsonOf(response));
        if (!parsed.success) throw unavailable();
        return parsed.data.html_url;
      });
      if (made.status !== 'connected') return made;
      return made.value === null ? { status: 'refused' } : { status: 'done', url: made.value };
    },

    find: async (scope, change, since) => {
      const found = await withAccess(deps, scope, (token, account) =>
        findChange((path, schema) => read(token, path, schema), change, account, since),
      );
      if (found.status !== 'connected') throw refusedAccess();
      return found.value;
    },
  };
}

type Read = <T>(path: string, schema: z.ZodType<T>) => Promise<T | null>;

/** Looks for the same words from the same person, because GitHub keeps no key of ours. */
async function findChange(
  read: Read,
  change: GithubChange,
  account: string,
  since: Date,
): Promise<string | null> {
  const { repo } = change;
  // GitHub's own `since` goes by the last update, so when it was made is checked too.
  const from = `since=${since.toISOString()}&per_page=100`;
  switch (change.kind) {
    case 'create_issue': {
      const query = `creator=${encodeURIComponent(account)}&state=all&${from}`;
      const issues = await read(`${repo}/issues?${query}`, z.array(Issue));
      const same = issues?.find(
        ({ title, body, created_at }) =>
          created_at >= since && title === change.title && (body ?? '') === change.body,
      );
      return same?.html_url ?? null;
    }
    case 'comment': {
      const comments = await read(
        `${repo}/issues/${change.number}/comments?${from}`,
        z.array(Comment),
      );
      const same = comments?.find(
        ({ user, body, created_at }) =>
          created_at >= since && user?.login === account && body === change.body,
      );
      return same?.html_url ?? null;
    }
    case 'close_issue': {
      const issue = await read(`${repo}/issues/${change.number}`, Issue);
      return issue?.state === 'closed' ? issue.html_url : null;
    }
  }
}

function requestFor(change: GithubChange) {
  const issues = `${change.repo}/issues`;
  switch (change.kind) {
    case 'create_issue':
      return { method: 'POST', path: issues, body: { title: change.title, body: change.body } };
    case 'comment':
      return {
        method: 'POST',
        path: `${issues}/${change.number}/comments`,
        body: { body: change.body },
      };
    case 'close_issue':
      return {
        method: 'PATCH',
        path: `${issues}/${change.number}`,
        body: { state: 'closed', state_reason: change.reason },
      };
  }
}

const issueOf = ({ title, state, pull_request }: z.infer<typeof Issue>): GithubIssue => ({
  title,
  isOpen: state === 'open',
  isPullRequest: pull_request !== undefined,
});

const unavailable = () => new EaraError('unavailable', 'GitHub is unavailable');
const refusedAccess = () => new EaraError('forbidden', 'GitHub refused the access');
