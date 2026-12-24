import { discordMessageOf, discordReactionOf } from '@channels/discord/events.ts';
import { describe, expect, it } from 'vitest';

const reaction = (fields: object) => ({
  user_id: 'u-sara',
  channel_id: 'dm-1',
  message_id: 'm-9',
  emoji: { name: '👍' },
  ...fields,
});

describe('discordReactionOf', () => {
  it("takes a 👍 or 👎 in a direct message, where Eara's answers go, and nothing else", () => {
    expect(discordReactionOf(reaction({}), 'bot-1')).toEqual({
      channel: 'discord',
      channelId: 'dm-1',
      ref: 'discord:dm-1:m-9',
      helpful: true,
    });
    expect(discordReactionOf(reaction({ emoji: { name: '👎🏾' } }), 'bot-1')?.helpful).toBe(false);
    // In a server, anyone could react to anything.
    expect(discordReactionOf(reaction({ guild_id: 'g-1' }), 'bot-1')).toBeNull();
    expect(discordReactionOf(reaction({ user_id: 'bot-1' }), 'bot-1')).toBeNull();
    expect(discordReactionOf(reaction({ emoji: { name: '🎉' } }), 'bot-1')).toBeNull();
  });
});

describe('discordMessageOf', () => {
  it('keeps the name of whoever a message mentions, not their code', () => {
    const message = discordMessageOf(
      {
        id: 'm-1',
        channel_id: 'c-1',
        guild_id: 'g-1',
        author: { id: 'u-sara', username: 'sara', global_name: 'Sara Lindqvist' },
        content: '<@bot-1> <@!u-lina> owns pricing, <@&role-1>',
        mentions: [
          { id: 'bot-1', username: 'eara', bot: true },
          { id: 'u-lina', username: 'lina', global_name: 'Lina Haddad' },
        ],
        timestamp: '2026-12-08T10:00:00Z',
      },
      'bot-1',
    );
    expect(message).toMatchObject({
      text: '@Lina Haddad owns pricing, <@&role-1>',
      mentionsEara: true,
    });
  });
});
