import { createTell } from '@worker/jobs/tell.ts';
import { expect, it, vi } from 'vitest';

it('writes in the chat they asked in, with the token of the Slack it is in', async () => {
  const sendMessage = vi.fn(async () => null);
  const post = vi.fn(async () => null);
  const find = async (teamId: string) => (teamId === 'T1' ? { botToken: 'token-1' } : null);
  const tell = createTell({
    telegram: { sendMessage },
    slack: { api: { post }, installs: { find } },
    discord: null,
  } as unknown as Parameters<typeof createTell>[0]);

  await tell({ channel: 'telegram', ref: '42' }, 'Hello');
  await tell({ channel: 'slack', ref: 'T1:D7' }, 'Hello');
  // Neither is there any more.
  await tell({ channel: 'slack', ref: 'T2:D7' }, 'Hello');
  await tell({ channel: 'discord', ref: '9' }, 'Hello');

  expect(sendMessage.mock.calls).toEqual([['42', 'Hello']]);
  expect(post.mock.calls).toEqual([['token-1', { channel: 'D7', text: 'Hello' }]]);
});
