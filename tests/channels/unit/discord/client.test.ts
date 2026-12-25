import { createDiscordClient } from '@channels/discord/client.ts';
import { expect, it } from 'vitest';

it('reads what was just said with names, and knows its own messages from other bots', async () => {
  const asked: string[] = [];
  const message = (author: object, content: string, mentions: object[] = []) => ({
    content,
    timestamp: '2026-12-08T10:00:00Z',
    author,
    mentions,
  });
  const eara = { id: 'bot-1', username: 'eara', bot: true };
  const lina = { id: 'u-lina', username: 'lina', global_name: 'Lina Haddad' };
  const client = createDiscordClient({
    token: 'bot-token',
    fetch: async (url) => {
      asked.push(new URL(url).pathname.replace('/api/v10', ''));
      if (url.endsWith('/users/@me')) return Response.json(eara);
      return Response.json([
        message({ id: 'bot-2', username: 'ci', bot: true }, 'Build passed'),
        message(eara, 'On it, <@u-lina>.', [lina]),
        message(lina, '<@bot-1> can you take that?', [eara]),
      ]);
    },
  });

  const lines = await client.history('c-1', { before: 'm-9', limit: 12 });
  expect(lines.map(({ speaker, text }) => [speaker, text])).toEqual([
    ['Lina Haddad', '@you can you take that?'],
    ['You (the assistant)', 'On it, @Lina Haddad.'],
    ['A bot', 'Build passed'],
  ]);

  // Who it is never changes, so it's asked once.
  await client.history('c-1', { before: 'm-9', limit: 12 });
  expect(asked.filter((path) => path === '/users/@me')).toHaveLength(1);
});
