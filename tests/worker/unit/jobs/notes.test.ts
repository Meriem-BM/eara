import type { AgentRequest, ChatRef } from '@eara/core';
import { personalNotesHandler } from '@worker/jobs/handlers/notes.ts';
import type { PersonalMessage } from '@worker/jobs/personal.ts';
import { describe, expect, it } from 'vitest';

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

// Their chat fails, so the job is given up. They still have to hear of it.
describe('giving up on notes', () => {
  const NOTE = { id: 'n1', input: { request: 'Find the date', canDo: true } };

  /** What they got, and where. */
  async function givenUp(told: boolean, works: { chat: boolean; email: boolean }) {
    const got: [where: string, text: string][] = [];
    const handler = personalNotesHandler({
      operations: { appliedIn: async () => [NOTE] },
      personal: {
        send: async (_member: unknown, { text }: PersonalMessage) => {
          if (!works.chat) throw new Error('the chat is down');
          got.push(['chat', text]);
          return 'chat';
        },
        byEmail: async (_member: unknown, { text, emailText }: PersonalMessage) => {
          if (works.email) got.push(['email', emailText ?? text]);
          return works.email;
        },
      },
    } as unknown as Parameters<typeof personalNotesHandler>[0]);
    await handler.giveUp?.({
      id: 'job-1',
      kind: 'personal_notes',
      state: told ? { told } : null,
      payload: { botId: 'b', title: 'Sync', scope: { workspaceId: 'w', personId: 'p' } },
    });
    return got;
  }

  it.each([
    ['chat', { chat: true, email: false }],
    ['email', { chat: false, email: true }],
  ])('says by %s that the work it promised failed', async (where, works) => {
    expect(await givenUp(true, works)).toEqual([[where, expect.stringContaining("I couldn't")]]);
  });

  it.each([
    ['chat', { chat: true, email: false }],
    ['email', { chat: false, email: true }],
  ])('sends notes nobody got by %s, and promises nothing', async (where, works) => {
    const got = await givenUp(false, works);
    expect(got).toEqual([[where, expect.stringContaining('Find the date')]]);
    expect(got[0]?.[1]).not.toContain('starting');
  });

  it.each([true, false])('fails when nothing reaches them (told before: %s)', async (told) => {
    await expect(givenUp(told, { chat: false, email: false })).rejects.toMatchObject({
      code: 'channel_unavailable',
    });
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
