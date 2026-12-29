import type { GithubSearch } from '@eara/core';

export const SERVER_URL = 'https://api.githubcopilot.com/mcp/';

export const SEARCH_TOOLS: Record<GithubSearch, string> = {
  issues: 'search_issues',
  pull_requests: 'search_pull_requests',
  code: 'search_code',
};

export const ISSUE_PARTS = { description: 'get', comments: 'get_comments' };

export const PULL_REQUEST_PARTS = {
  ...ISSUE_PARTS,
  reviews: 'get_reviews',
  changes: 'get_diff',
};

/** The server offers nothing else to this connection, and nothing that writes. */
export const LIMITS = {
  'x-mcp-readonly': 'true',
  'x-mcp-tools': [
    ...Object.values(SEARCH_TOOLS),
    'issue_read',
    'pull_request_read',
    'get_file_contents',
  ].join(','),
};

export const RESULTS = 10;

export const COMMENTS = 30;

/** Enough to recognise a search result. Reading it gives the rest. */
export const RESULT_CHARS = 1_000;

/** About what a chat answer can take in. */
export const READ_CHARS = 12_000;
