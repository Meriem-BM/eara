import type { DiscordMessageJob } from '@eara/core';

/** Discord, faked at the client: what the bot sent where. */
export const discord = {
  sent: [] as Array<{ channelId: string; text: string }>,
  applicationId: '1234567890',
  /** Queues this message as the Gateway would, and runs the job. The app under test sets it. */
  say: async (_message: DiscordMessageJob): Promise<void> => {},
  client: {
    send: async (channelId: string, text: string) => {
      discord.sent.push({ channelId, text });
      return `m-${discord.sent.length}`;
    },
    openDm: async (userId: string) => `dm-${userId}`,
    history: async () => [],
  },
};
