import type { GithubAnswer, GithubItem, GithubPart, GithubReader, Scope } from '@eara/core';
import { callMcpTool } from '../mcp/client.ts';
import type { McpServer } from '../mcp/types/client.ts';
import { withAccess } from './access.ts';
import {
  COMMENTS,
  ISSUE_PARTS,
  LIMITS,
  PULL_REQUEST_PARTS,
  READ_CHARS,
  RESULT_CHARS,
  RESULTS,
  SEARCH_TOOLS,
  SERVER_URL,
} from './constants/reader.ts';
import { readable } from './readable.ts';
import type { GithubAccessDeps } from './types/access.ts';

// Reads GitHub through its own MCP server, as the member who asks.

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
