import type {
  GithubAnswer,
  GithubItem,
  GithubPart,
  GithubReader,
  GithubSearch,
  Scope,
} from '@eara/core';
import { callMcpTool, type McpServer } from '../mcp/client.ts';
import { type GithubAccessDeps, withAccess } from './access.ts';
import { readable } from './readable.ts';

// Reads GitHub through its own MCP server, as the member who asks.

const SERVER_URL = 'https://api.githubcopilot.com/mcp/';

const SEARCH_TOOLS: Record<GithubSearch, string> = {
  issues: 'search_issues',
  pull_requests: 'search_pull_requests',
  code: 'search_code',
};
const ISSUE_PARTS = { description: 'get', comments: 'get_comments' };
const PULL_REQUEST_PARTS = {
  ...ISSUE_PARTS,
  reviews: 'get_reviews',
  changes: 'get_diff',
};

/** The server offers nothing else to this connection, and nothing that writes. */
const LIMITS = {
  'x-mcp-readonly': 'true',
  'x-mcp-tools': [
    ...Object.values(SEARCH_TOOLS),
    'issue_read',
    'pull_request_read',
    'get_file_contents',
  ].join(','),
};

const RESULTS = 10;
const COMMENTS = 30;
/** Enough to recognise a search result. Reading it gives the rest. */
const RESULT_CHARS = 1_000;
/** About what a chat answer can take in. */
const READ_CHARS = 12_000;

export function createGithubReader(
  deps: GithubAccessDeps & Pick<McpServer, 'fetch'>,
): GithubReader {
  /** The texts of one tool call, or why there was no access to make it. */
  async function ask(
    scope: Scope,
    tool: string,
    input: Record<string, unknown>,
    itemsOf: (texts: string[]) => GithubItem[],
  ): Promise<GithubAnswer> {
    const answer = await withAccess(deps, scope, (accessToken) =>
      callMcpTool(
        {
          url: SERVER_URL,
          headers: { ...LIMITS, authorization: `Bearer ${accessToken}` },
          fetch: deps.fetch,
        },
        tool,
        input,
      ),
    );
    if (answer.status !== 'connected') return answer;
    return { status: 'connected', items: itemsOf(answer.value) };
  }

  return {
    search: (scope, what, query) =>
      ask(scope, SEARCH_TOOLS[what], { query, perPage: RESULTS }, (texts) =>
        texts
          .flatMap(readable)
          .slice(0, RESULTS)
          .map((text, at) => ({
            id: `${what}: ${query} #${at + 1}`,
            text: cut(text, RESULT_CHARS),
          })),
      ),

    read: (scope, { repo, number, ...wanted }) =>
      ask(scope, `${wanted.kind}_read`, readInput(repo, number, wanted), (texts) => [
        whole(`${repo}#${number} ${wanted.part}`, texts.flatMap(readable)),
      ]),

    file: (scope, { repo, path, ref }) =>
      ask(
        scope,
        'get_file_contents',
        { ...ownerAndName(repo), path, ...(ref === null ? {} : { ref }) },
        // A file is shown as it is, even when it is JSON itself.
        (texts) => [whole(`${repo}/${path}${ref === null ? '' : `@${ref}`}`, texts)],
      ),
  };
}

function readInput(repo: string, number: number, wanted: GithubPart): Record<string, unknown> {
  const page = wanted.part === 'comments' ? { perPage: COMMENTS } : {};
  return wanted.kind === 'issue'
    ? { ...ownerAndName(repo), issue_number: number, method: ISSUE_PARTS[wanted.part], ...page }
    : {
        ...ownerAndName(repo),
        pullNumber: number,
        method: PULL_REQUEST_PARTS[wanted.part],
        ...page,
      };
}

function ownerAndName(repo: string): { owner: string; repo: string } {
  const [owner = '', name = ''] = repo.split('/');
  return { owner, repo: name };
}

/** One item, named first, because its text alone may not say which issue or file it is. */
const whole = (id: string, texts: string[]): GithubItem => ({
  id,
  text: `${id}\n${cut(texts.join('\n\n') || 'Nothing here.', READ_CHARS)}`,
});

const cut = (text: string, chars: number) =>
  text.length > chars ? `${text.slice(0, chars)}…` : text;
