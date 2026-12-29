import { EaraError, type GithubAnswer, type GithubPart, GithubRepo } from '@eara/core';
import { z } from 'zod';
import { defineReadTool, serviceOf } from '../definition.ts';
import type { OutsideItem } from '../types/citable.ts';
import type { ToolOutput } from '../types/tool.ts';

// Reads the asker's own GitHub. Only offered in a private chat, because others in a group may
// not have access to the same repositories.

const Repo = GithubRepo.describe('The repository, as owner/name.');

export const searchGithubTool = defineReadTool({
  name: 'search_github',
  description:
    'Search the asker\'s GitHub for issues, pull requests or code: "which pull requests wait for my review", "is there an issue about the login bug". Returns the start of each result.',
  input: z.object({
    what: z.enum(['issues', 'pull_requests', 'code']),
    query: z
      .string()
      .min(1)
      .max(250)
      .describe(
        "GitHub's own search words. `@me` is the asker. For example: `is:open review-requested:@me`, `repo:acme/shop is:closed login`.",
      ),
  }),
  surfaces: ['chat'],
  privateOnly: true,
  needs: 'github',
  run: async (ctx, { what, query }) =>
    outputOf(
      await serviceOf(ctx, 'github').search(ctx.scope, what, query),
      'Nothing on GitHub matches that.',
    ),
});

export const readGithubTool = defineReadTool({
  name: 'read_github',
  description:
    'Read one issue or pull request on GitHub: its description, its comments, and for a pull request also its reviews or its changes (the diff).',
  input: z.object({
    kind: z.enum(['issue', 'pull_request']),
    repo: Repo,
    number: z.number().int().positive(),
    part: z.enum(['description', 'comments', 'reviews', 'changes']),
  }),
  surfaces: ['chat'],
  privateOnly: true,
  needs: 'github',
  run: async (ctx, { kind, repo, number, part }) => {
    const wanted = partOf(kind, part);
    return outputOf(await serviceOf(ctx, 'github').read(ctx.scope, { ...wanted, repo, number }));
  },
});

export const readGithubFileTool = defineReadTool({
  name: 'read_github_file',
  description: 'Read one file in a GitHub repository, or list what a folder holds.',
  input: z.object({
    repo: Repo,
    path: z.string().max(500).describe('Like `src/app.ts`. `/` is the top folder.'),
    ref: z
      .string()
      .max(200)
      .optional()
      .describe('A branch, tag or commit. The main branch when left out.'),
  }),
  surfaces: ['chat'],
  privateOnly: true,
  needs: 'github',
  run: async (ctx, { repo, path, ref }) =>
    outputOf(await serviceOf(ctx, 'github').file(ctx.scope, { repo, path, ref: ref ?? null })),
});

function partOf(
  kind: GithubPart['kind'],
  part: 'description' | 'comments' | 'reviews' | 'changes',
): GithubPart {
  if (kind === 'pull_request') return { kind, part };
  if (part === 'description' || part === 'comments') return { kind, part };
  throw new EaraError('invalid_input', 'An issue only has a description and comments.');
}

/** A missing connection or an empty search is an item too, so the model can cite it. */
function outputOf(answer: GithubAnswer, none = 'Nothing here.'): ToolOutput {
  return { receipts: itemsOf(answer, none), data: { status: answer.status } };
}

function itemsOf(answer: GithubAnswer, none: string): OutsideItem[] {
  if (answer.status === 'not_connected') {
    return [status('No GitHub is connected. The asker can connect theirs in Integrations.')];
  }
  if (answer.status === 'revoked') {
    return [status('GitHub was disconnected. The asker can reconnect it in Integrations.')];
  }
  if (answer.items.length === 0) return [status(none)];
  return answer.items.map(({ id, text }) => ({ type: 'github', id, text }));
}

const status = (text: string): OutsideItem => ({ type: 'github', id: 'status', text });
