import { discordReactionOf } from '@channels/discord/events.ts';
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
