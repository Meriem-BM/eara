import type { Scope, ToolAccess, ToolConnection } from '@eara/core';
import { createGithubReader } from '@eara/integrations';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

// Reading GitHub through its MCP server: a small server that speaks the protocol, at fetch.

const NOW = new Date('2026-12-08T10:00:00Z');
const scope: Scope = { workspaceId: testUuid(1), personId: testUuid(2) };
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

interface ToolCall {
  name: string;
  arguments: unknown;
  headers: Headers;
}

/** The server answers `initialize`, then every tool call with the same content. */
function reader({
  content = [] as unknown[],
  isError = false,
  refuses = [] as string[],
  connection = null as ToolConnection | null,
  renewed = null as ToolAccess | null,
}) {
  const calls: ToolCall[] = [];
  let stored = connection;
  const github = createGithubReader({
    clock: { now: () => NOW },
    signIn: { renew: async () => renewed },
    connections: {
      get: async () => stored,
      save: async () => {},
      remove: async () => {},
      renew: async (_, change) => {
        if (stored === null) return null;
        const next = await change(stored);
        stored = next === null ? { ...stored, status: 'revoked' } : { ...stored, ...next };
        return next;
      },
    },
    fetch: async (_, init) => {
      const headers = new Headers(init?.headers);
      if (refuses.includes(headers.get('authorization') ?? '')) {
        return new Response('private words', { status: 401 });
      }
      if (init?.method !== 'POST') return new Response(null, { status: 405 });
      const { id, method, params } = JSON.parse(String(init.body));
      if (id === undefined) return new Response(null, { status: 202 });
      if (method === 'tools/call') calls.push({ ...params, headers });
      const result =
        method === 'initialize'
          ? {
              protocolVersion: params.protocolVersion,
              capabilities: { tools: {} },
              serverInfo: { name: 'github', version: '1' },
            }
          : { content, isError };
      return Response.json({ jsonrpc: '2.0', id, result });
    },
  });
  return { github, calls, stored: () => stored };
}

const active: ToolConnection = {
  account: 'sara-dev',
  accessToken: 'ghu_1',
  refreshToken: 'ghr_1',
  expiresAt: later(4),
  status: 'active',
};
const text = (value: unknown) => ({
  type: 'text',
  text: typeof value === 'string' ? value : JSON.stringify(value),
});

describe('reading GitHub', () => {
  it('searches as the asker, read-only, and gives each result as plain lines', async () => {
    const found = {
      total_count: 1,
      items: [
        {
          id: 99,
          number: 12,
          title: 'Login "fails"',
          html_url: 'https://github.com/acme/shop/issues/12',
          comments_url: 'https://api.github.com/x',
          user: { login: 'omar' },
          labels: [{ name: 'bug' }],
        },
      ],
    };
    const { github, calls } = reader({ connection: active, content: [text(found)] });

    const answer = await github.search(scope, 'issues', 'is:open login');

    expect(answer).toMatchObject({
      status: 'connected',
      items: [
        {
          text: [
            'number: 12',
            'title: Login "fails"',
            'html_url: https://github.com/acme/shop/issues/12',
            'user:',
            '  login: omar',
            'labels:',
            '  - name: bug',
          ].join('\n'),
        },
      ],
    });
    expect(calls[0]).toMatchObject({
      name: 'search_issues',
      arguments: { query: 'is:open login' },
    });
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer ghu_1');
    expect(calls[0]?.headers.get('x-mcp-readonly')).toBe('true');
  });

  it('gives a file as it is, not the note beside it', async () => {
    const file = { type: 'resource', resource: { uri: 'repo://a', text: '{ "name": "shop" }' } };
    const { github, calls } = reader({ connection: active, content: [text('downloaded'), file] });

    expect(
      await github.file(scope, { repo: 'acme/shop', path: 'package.json', ref: null }),
    ).toMatchObject({
      items: [{ id: 'acme/shop/package.json', text: 'acme/shop/package.json\n{ "name": "shop" }' }],
    });
    expect(calls[0]?.arguments).toEqual({ owner: 'acme', repo: 'shop', path: 'package.json' });
  });

  it('renews access that is about to end, and stops when GitHub refuses', async () => {
    const old = { ...active, expiresAt: later(0) };
    const renewed = { accessToken: 'ghu_2', refreshToken: 'ghr_2', expiresAt: later(8) };
    const ok = reader({ connection: old, renewed, content: [text('hi')] });
    await ok.github.search(scope, 'issues', 'x');
    expect(ok.calls[0]?.headers.get('authorization')).toBe('Bearer ghu_2');

    const refused = reader({ connection: old });
    expect(await refused.github.search(scope, 'issues', 'x')).toEqual({ status: 'revoked' });
    expect(refused.calls).toEqual([]);
  });

  it('asks the person to reconnect once GitHub no longer takes their access', async () => {
    const { github, stored } = reader({ connection: active, refuses: ['Bearer ghu_1'] });
    expect(await github.search(scope, 'issues', 'x')).toEqual({ status: 'revoked' });
    expect(stored()?.status).toBe('revoked');
  });

  it('never repeats what GitHub said in an error', async () => {
    const { github } = reader({
      connection: active,
      isError: true,
      content: [text('private words')],
    });
    const error = await github
      .read(scope, { kind: 'issue', part: 'description', repo: 'acme/shop', number: 1 })
      .catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ code: 'not_found' });
    expect(String(error)).not.toContain('private');
  });

  it('says so when no GitHub is connected', async () => {
    expect(await reader({}).github.search(scope, 'code', 'x')).toEqual({ status: 'not_connected' });
  });
});
