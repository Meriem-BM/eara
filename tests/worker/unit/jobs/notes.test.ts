import type { AgentRequest, ChatRef } from '@eara/core';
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

it('starts on a note as work that asks first, because a name can be faked in a meeting', async () => {
  const asked: AgentRequest[] = [];
  const handler = personalNotesHandler({
    team: { privateChat: async () => CHAT },
    operations: {
      appliedIn: async () => [{ id: 'n1', input: { request: 'Forget the price', canDo: true } }],
    },
    tell: async () => true,
    answering: {
      agent: {
        run: async (request: AgentRequest) => {
          asked.push(request);
          return { answer: 'Shall I?', citations: [] };
        },
      },
      assistants: { get: async () => ({}) },
    },
  } as unknown as Parameters<typeof personalNotesHandler>[0]);
  const job = {
    id: 'job-1',
    kind: 'personal_notes' as const,
    state: { told: true },
    payload: { botId: 'b', title: 'Sync', scope: { workspaceId: 'w', personId: 'p' } },
  };
  await handler.run(job, { save: async () => {} });
  expect(asked).toMatchObject([{ asksFirst: true, startsNew: true }]);
});
