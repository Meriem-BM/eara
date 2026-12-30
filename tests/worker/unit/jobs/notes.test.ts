import type { ChatRef } from '@eara/core';
import { personalNotesHandler } from '@worker/jobs/handlers/notes.ts';
import { expect, it } from 'vitest';

const CHAT: ChatRef = { channel: 'telegram', ref: '111' };

// They were told that Eara is starting on it, and then it can't write there any more.
it.each([
  ['the channel is not set up any more', CHAT],
  ['they unlinked the chat', null],
])('fails, so it goes by email, when %s', async (_why, chat) => {
  const handler = personalNotesHandler({
    team: { privateChat: async () => chat },
    operations: {
      appliedIn: async () => [{ id: 'n1', input: { request: 'Find the date', canDo: true } }],
    },
    personal: { send: async () => 'chat', byEmail: async () => true },
    tell: async () => false,
    answering: {
      agent: { run: async () => ({ answer: 'Friday.', citations: [] }) },
      assistants: { get: async () => ({}) },
    },
  } as unknown as Parameters<typeof personalNotesHandler>[0]);
  const job = {
    id: 'job-1',
    kind: 'personal_notes' as const,
    state: { told: true },
    payload: { botId: 'b', title: 'Sync', scope: { workspaceId: 'w', personId: 'p' } },
  };
  await expect(handler.run(job, { save: async () => {} })).rejects.toMatchObject({
    code: 'channel_unavailable',
  });
});
