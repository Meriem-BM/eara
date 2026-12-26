import type { GithubChange, Scope } from '@eara/core';
import { createGithubWriter } from '@eara/integrations';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

// Changing GitHub, at fetch.

const NOW = new Date('2026-12-08T10:00:00Z');
const scope: Scope = { workspaceId: testUuid(1), personId: testUuid(2) };
const URL = 'https://github.com/acme/shop/issues/7#c1';
const comment: GithubChange = { kind: 'comment', repo: 'acme/shop', number: 7, body: 'Fixed.' };

function writer(status: number, body: unknown) {
  const calls: { url: string; method: string; body: unknown; redirect?: string }[] = [];
  const github = createGithubWriter({
    clock: { now: () => NOW },
    signIn: { renew: async () => null },
    connections: {
      get: async () => ({
        account: 'sara-dev',
        accessToken: 'ghu_1',
        refreshToken: 'ghr_1',
        expiresAt: new Date(NOW.getTime() + 3_600_000),
        status: 'active',
      }),
      save: async () => {},
      renew: async () => null,
      remove: async () => {},
    },
    sleep: async () => {},
    fetch: async (url, init) => {
      const sent = init.body === undefined ? null : JSON.parse(String(init.body));
      const { method = 'GET', redirect } = init;
      calls.push({ url, method, body: sent, ...(redirect && { redirect }) });
      return Response.json(body, { status });
    },
  });
  return { github, calls };
}

describe('changing GitHub', () => {
  it('posts the words once, and gives the link', async () => {
    const { github, calls } = writer(201, { html_url: URL });
    expect(await github.make(scope, comment)).toEqual({ status: 'done', url: URL });
    expect(calls).toEqual([
      {
        url: 'https://api.github.com/repos/acme/shop/issues/7/comments',
        method: 'POST',
        body: { body: 'Fixed.' },
        redirect: 'manual',
      },
    ]);
  });

  it('tells a refusal from an outcome nobody knows, and never sends twice', async () => {
    expect(await writer(403, {}).github.make(scope, comment)).toEqual({ status: 'refused' });
    // A renamed repository. Following it would turn the post into a read.
    expect(await writer(301, {}).github.make(scope, comment)).toEqual({ status: 'refused' });
    const down = writer(502, {});
    await expect(down.github.make(scope, comment)).rejects.toMatchObject({ code: 'unavailable' });
    expect(down.calls).toHaveLength(1);
  });

  it('finds a change only by the same person and the same words', async () => {
    const by = (login: string, body: string) =>
      writer(200, [
        { body, html_url: URL, user: { login }, created_at: NOW.toISOString() },
      ]).github.find(scope, comment, NOW);
    expect(await by('sara-dev', 'Fixed.')).toBe(URL);
    expect(await by('omar', 'Fixed.')).toBeNull();
    expect(await by('sara-dev', 'Fixed. Not!')).toBeNull();
  });

  it('never takes an older one with the same words for it, even when it changed since', async () => {
    const older = {
      title: 'Slow search',
      body: 'It is slow.',
      state: 'open',
      html_url: URL,
      created_at: '2026-12-01T10:00:00Z',
    };
    const change: GithubChange = {
      kind: 'create_issue',
      repo: 'acme/shop',
      title: older.title,
      body: older.body,
    };
    const find = (issue: object) => writer(200, [issue]).github.find(scope, change, NOW);
    expect(await find(older)).toBeNull();
    expect(await find({ ...older, created_at: NOW.toISOString() })).toBe(URL);
  });

  it("doesn't take a rate limit for a change that was not made", async () => {
    await expect(writer(403, {}).github.find(scope, comment, NOW)).rejects.toMatchObject({
      code: 'unavailable',
    });
  });

  it('sees whether anyone can read the repository, and a pull request for what it is', async () => {
    const both = {
      private: false,
      title: 'Faster search',
      body: null,
      state: 'open',
      html_url: URL,
      created_at: NOW.toISOString(),
      pull_request: {},
    };
    expect(await writer(200, both).github.look(scope, 'acme/shop', 7)).toEqual({
      status: 'found',
      isPublic: true,
      issue: { title: 'Faster search', isOpen: true, isPullRequest: true },
    });
    expect(await writer(404, {}).github.look(scope, 'acme/shop', 7)).toEqual({ status: 'missing' });
  });
});
