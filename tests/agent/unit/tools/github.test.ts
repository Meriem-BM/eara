import { en } from '@agent/wording/en.ts';
import { TOOLS, type ToolContext } from '@eara/agent';
import type { GithubChange, GithubChanged, GithubPlace, GithubWriter } from '@eara/core';
import { describe, expect, it } from 'vitest';

// Changing GitHub: what the asker is shown, and that nothing else is sent.

const KEY = '0000aaaa-bbbb-4ccc-8ddd-eeeeffff0000';
const URL = 'https://github.test/acme/shop/issues/7';
const issue = { title: 'Login fails', isOpen: true, isPullRequest: false };

function github({
  place = { status: 'found', isPublic: false, issue } as GithubPlace,
  made = { status: 'done', url: URL } as GithubChanged,
} = {}) {
  const sent: GithubChange[] = [];
  const githubChanges: GithubWriter = {
    look: async () => place,
    make: async (_, change) => {
      sent.push(change);
      return made;
    },
    find: async () => null,
  };
  const ctx = {
    scope: { workspaceId: 'w', personId: 'p' },
    githubChanges,
    wording: en,
  } as unknown as ToolContext;
  return { ctx, sent };
}

function tool(name: string) {
  const found = TOOLS.find((each) => each.name === name);
  if (found?.effect !== 'action') throw new Error(`no ${name}`);
  return found;
}

const draft = { repo: 'acme/shop', title: 'Slow search', body: 'It takes 9 seconds.' };

describe('changing GitHub', () => {
  it('always asks first, shows every word, and then sends just that', async () => {
    const { ctx, sent } = github({ place: { status: 'found', isPublic: true, issue: null } });
    const create = tool('create_github_issue');
    expect(create.approval).toBe('ask');

    const checked = await create.check(ctx, draft);
    if (!checked.ok) throw new Error(checked.error.message);
    for (const shown of [...Object.values(draft), 'anyone can read it']) {
      expect(checked.description).toContain(shown);
    }
    expect(sent).toEqual([]);

    const done = await create.call(ctx, checked.change, KEY);
    expect(sent).toEqual([{ kind: 'create_issue', ...draft }]);
    expect(done).toMatchObject({ ok: true, output: { receipts: [{ type: 'live', id: URL }] } });
  });

  it('sends no character the asker could not see, and no path posing as a repository', async () => {
    const { ctx } = github({ place: { status: 'found', isPublic: true, issue: null } });
    const create = tool('create_github_issue');
    const hidden = await create.check(ctx, { ...draft, title: 'Slow\u200B search' });
    expect(hidden).toMatchObject({ ok: true, change: { title: 'Slow search' } });
    for (const repo of ['../user', 'acme/..', './shop']) {
      expect(await create.check(ctx, { ...draft, repo })).toMatchObject({ ok: false });
    }
  });

  it('closes only an open issue, never a pull request', async () => {
    const close = async (isOpen: boolean, isPullRequest: boolean) => {
      const place = {
        status: 'found' as const,
        isPublic: false,
        issue: { ...issue, isOpen, isPullRequest },
      };
      const input = { repo: 'acme/shop', number: 7, reason: 'completed' };
      return (await tool('close_github_issue').check(github({ place }).ctx, input)).ok;
    };
    expect(await close(true, false)).toBe(true);
    expect(await close(true, true)).toBe(false);
    expect(await close(false, false)).toBe(false);
  });

  it('says so when it is out of reach, or GitHub refuses', async () => {
    const comment = tool('comment_on_github');
    const input = { repo: 'acme/shop', number: 7, body: 'Hi' };
    expect(await comment.check(github({ place: { status: 'missing' } }).ctx, input)).toMatchObject({
      error: { message: en.github.missing },
    });
    const { ctx } = github({ made: { status: 'refused' } });
    expect(await comment.call(ctx, { kind: 'comment', ...input }, KEY)).toMatchObject({
      ok: false,
      error: { code: 'forbidden', message: en.github.refused, forPerson: true },
    });
  });
});
