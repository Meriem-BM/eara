import { defineActionTool, TOOLS, toolsetFor } from '@eara/agent';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('the tool registry', () => {
  it("has unique tool names, and every tool's input is an object", () => {
    const names = TOOLS.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of TOOLS) expect(tool.input).toBeInstanceOf(z.ZodObject);
  });

  it('offers no_reply only where a message may need no reply', () => {
    const names = (allowNoReply: boolean) =>
      toolsetFor('chat', { allowNoReply, private: true }).map((tool) => tool.name);
    expect(names(true)).toContain('no_reply');
    expect(names(false)).not.toContain('no_reply');
    expect(names(false)).toContain('answer');
  });

  it('offers clarify in a chat, not in an email', () => {
    const names = (surface: 'chat' | 'email') =>
      toolsetFor(surface, { allowNoReply: false, private: true }).map((tool) => tool.name);
    expect(names('chat')).toContain('clarify');
    expect(names('email')).not.toContain('clarify');
    const elsewhere = toolsetFor('chat', { allowNoReply: false, private: true, askBack: false });
    expect(elsewhere.map((tool) => tool.name)).not.toContain('clarify');
  });

  it("offers a change that asks first only where the asker's yes comes back", () => {
    const names = (askBack: boolean) =>
      toolsetFor('chat', { allowNoReply: false, private: true, askBack }).map((tool) => tool.name);
    expect(names(true)).toContain('book_meeting');
    expect(names(false)).not.toContain('book_meeting');
  });

  it('offers plan on every surface, with or without tools that change something', () => {
    const book = defineActionTool({
      name: 'book_meeting',
      description: 'Books a meeting.',
      input: z.object({}),
      change: z.object({}),
      surfaces: ['chat'],
      approval: 'none',
      prepare: async (_ctx, change) => ({ description: 'Book a meeting.', change }),
      run: async () => ({ receipts: [] }),
    });
    const names = (tools: Parameters<typeof toolsetFor>[2]) =>
      toolsetFor('chat', { allowNoReply: false, private: true }, tools).map((tool) => tool.name);
    expect(names(TOOLS)).toContain('plan');
    expect(names([...TOOLS, book])).toContain('plan');
    expect(
      toolsetFor('email', { allowNoReply: false, private: false }).map((tool) => tool.name),
    ).toContain('plan');
  });

  it.each([
    'list_meetings',
    'search_github',
    'read_github',
    'read_github_file',
    'create_github_issue',
    'comment_on_github',
    'close_github_issue',
  ])('%s is offered only in a private chat', (name) => {
    const offered = (surface: 'chat' | 'email', isPrivate: boolean) =>
      toolsetFor(surface, {
        allowNoReply: false,
        private: isPrivate,
        usesGithub: true,
        changesGithub: true,
      }).some((tool) => tool.name === name);
    expect(offered('chat', true)).toBe(true);
    expect(offered('chat', false)).toBe(false);
    expect(offered('email', true)).toBe(false);
  });
});
