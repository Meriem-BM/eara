import {
  AddComment,
  CloseIssue,
  CreateIssue,
  type GithubChange,
  type GithubPlace,
  GithubRepo,
} from '@eara/core';
import { stripHidden } from '@eara/guard';
import { z } from 'zod';
import type { Wording } from '../../wording/wording.ts';
import { liveItem } from '../citable.ts';
import { AskerError, defineActionTool, serviceOf } from '../definition.ts';
import type { ToolContext, ToolOutput } from '../types/tool.ts';

// Changes GitHub as the asker. They see the exact words and say yes first, because everyone who
// can open the repository will read them.

const Repo = GithubRepo.describe('The repository, as owner/name.');
const Num = z.number().int().positive();
const SEEN = 'The asker is shown exactly what will be posted and says yes first.';

/** Nothing is posted that the asker couldn't see when they said yes. */
const Words = (max: number) => z.string().max(max).overwrite(stripHidden).trim().min(1);
const Body = Words(4_000);

const offered = {
  surfaces: ['chat'],
  privateOnly: true,
  needs: 'githubChanges',
  approval: 'ask',
} as const;

export const createIssueTool = defineActionTool({
  name: 'create_github_issue',
  description: `Opens an issue on GitHub, as the asker. ${SEEN}`,
  input: z.object({
    repo: Repo,
    title: Words(200),
    body: Body.describe('What the issue says, in Markdown.'),
  }),
  change: CreateIssue,
  ...offered,
  prepare: async (ctx, { repo, title, body }) => {
    const words = ctx.wording.github;
    const place = await lookAt(ctx, repo, null);
    if ('refusal' in place) return place;
    return {
      description: words.createIssue({ repo, title, body, isPublic: place.isPublic }),
      change: { kind: 'create_issue' as const, repo, title, body },
    };
  },
  run: make,
});

export const commentTool = defineActionTool({
  name: 'comment_on_github',
  description: `Adds a comment to an issue or a pull request on GitHub, as the asker. ${SEEN}`,
  input: z.object({ repo: Repo, number: Num, body: Body.describe('The comment, in Markdown.') }),
  change: AddComment,
  ...offered,
  prepare: async (ctx, { repo, number, body }) => {
    const words = ctx.wording.github;
    const place = await lookAt(ctx, repo, number);
    if ('refusal' in place) return place;
    const where = `${repo}#${number}`;
    const { title = '' } = place.issue ?? {};
    return {
      description: words.comment({ where, title, body, isPublic: place.isPublic }),
      change: { kind: 'comment' as const, repo, number, body },
    };
  },
  run: make,
});

export const closeIssueTool = defineActionTool({
  name: 'close_github_issue',
  description:
    'Closes an issue on GitHub, as the asker. Never a pull request. The asker says yes first.',
  input: z.object({
    repo: Repo,
    number: Num,
    reason: z
      .enum(['completed', 'not_planned'])
      .describe('`completed` when it is done, `not_planned` when it will not be.'),
  }),
  change: CloseIssue,
  ...offered,
  prepare: async (ctx, { repo, number, reason }) => {
    const words = ctx.wording.github;
    const place = await lookAt(ctx, repo, number);
    if ('refusal' in place) return place;
    const { issue } = place;
    if (issue === null || issue.isPullRequest) return { refusal: words.notAnIssue };
    if (!issue.isOpen) return { refusal: words.alreadyClosed };
    return {
      description: words.closeIssue(`${repo}#${number}`, issue.title, reason),
      change: { kind: 'close_issue' as const, repo, number, reason },
    };
  },
  run: make,
});

/** The place as it is now, or why nothing can be changed there. */
async function lookAt(
  ctx: ToolContext,
  repo: string,
  number: number | null,
): Promise<Extract<GithubPlace, { status: 'found' }> | { refusal: string }> {
  const words = ctx.wording.github;
  const place = await serviceOf(ctx, 'githubChanges').look(ctx.scope, repo, number);
  switch (place.status) {
    case 'found':
      return place;
    case 'missing':
      return { refusal: words.missing };
    default:
      return { refusal: words.connect };
  }
}

async function make(ctx: ToolContext, change: GithubChange): Promise<ToolOutput> {
  const words = ctx.wording.github;
  const made = await serviceOf(ctx, 'githubChanges').make(ctx.scope, change);
  if (made.status === 'done') {
    return { receipts: [liveItem(made.url, doneText(words, change, made.url))] };
  }
  throw new AskerError('forbidden', made.status === 'refused' ? words.refused : words.connect);
}

function doneText(words: Wording['github'], change: GithubChange, url: string): string {
  switch (change.kind) {
    case 'create_issue':
      return words.created(change.title, url);
    case 'comment':
      return words.commented(url);
    case 'close_issue':
      return words.closed(url);
  }
}
