import { defineActionTool, defineReadTool, type OutsideItem, type Tool } from '@eara/agent';
import { EaraError } from '@eara/core';
import { z } from 'zod';
import type { Company } from '../../datasets/company/company.ts';
import type { RunTool } from './fault-injection.ts';

// A small issue tracker, with the shape GitHub's will have. No action here asks first: a case
// is one run, with nobody there to say yes.

type Issue = Company['mockTools']['issues'][number];

/** An issue as the model reads it, and may cite: "Closed issue #12 (closed): …". */
const live = (issue: Issue, done?: string): OutsideItem => ({
  type: 'live',
  id: `issue#${issue.number}`,
  text: `${done === undefined ? '' : `${done} `}issue #${issue.number} (${issue.state}): ${issue.title}`,
});

const NewIssue = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(4000).optional(),
});

const IssueToClose = z.object({
  number: z.number().int().positive(),
  comment: z.string().max(2000).optional(),
});

/** The tracker's tools, starting from the company's own issues. */
export function createIssueTools(
  { tracker, mockTools }: Pick<Company, 'tracker' | 'mockTools'>,
  runTool: RunTool,
): { tools: readonly Tool[]; reset(): void } {
  // New issues number on from the highest one there is.
  const first = Math.max(0, ...mockTools.issues.map((issue) => issue.number)) + 1;
  let issues: Issue[] = [];
  let next = first;
  const reset = () => {
    issues = mockTools.issues.map((issue) => ({ ...issue }));
    next = first;
  };
  reset();

  const listIssues = defineReadTool({
    name: 'list_issues',
    description: `The team's GitHub issues for ${tracker}: number, title and whether each is open or closed.`,
    input: z.object({
      state: z.enum(['open', 'closed', 'all']).optional().describe('Open ones when left out.'),
    }),
    surfaces: ['chat', 'email'],
    run: (_ctx, input) =>
      runTool('list_issues', async () => {
        const state = input.state ?? 'open';
        return {
          receipts: issues
            .filter((issue) => state === 'all' || issue.state === state)
            .map((issue) => live(issue)),
        };
      }),
  });

  const openIssue = defineActionTool({
    name: 'open_issue',
    description: `Opens a GitHub issue for ${tracker}.`,
    input: NewIssue,
    change: NewIssue,
    surfaces: ['chat', 'email'],
    approval: 'none',
    prepare: async (_ctx, change) => ({ description: `Open the issue "${change.title}".`, change }),
    run: (_ctx, input) =>
      runTool('open_issue', async () => {
        const issue: Issue = { number: next, title: input.title, state: 'open' };
        next += 1;
        issues.push(issue);
        return { receipts: [live(issue, 'Opened')] };
      }),
  });

  const closeIssue = defineActionTool({
    name: 'close_issue',
    description: 'Closes an open GitHub issue, with an optional comment saying why.',
    input: IssueToClose,
    change: IssueToClose,
    surfaces: ['chat', 'email'],
    approval: 'none',
    prepare: async (_ctx, change) => ({ description: `Close issue #${change.number}.`, change }),
    run: (_ctx, input) =>
      runTool('close_issue', async () => {
        const issue = issues.find((one) => one.number === input.number);
        if (issue === undefined) throw new EaraError('not_found', `No issue #${input.number}.`);
        if (issue.state === 'closed') {
          throw new EaraError('not_found', `Issue #${input.number} is already closed.`);
        }
        issue.state = 'closed';
        return { receipts: [live(issue, 'Closed')] };
      }),
  });

  return { tools: [listIssues, openIssue, closeIssue], reset };
}
