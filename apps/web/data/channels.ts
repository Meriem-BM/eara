import { cache } from 'react';
import { ChannelSetup, DiscordLink, MyChannels, SlackStatus, TelegramLink } from '@eara/core';
import { chatConnections } from '@web/common/utils/chat-connections.ts';
import { api } from '@web/lib/api.ts';
import { orNull } from '@web/lib/errors.ts';

export const getMyChannels = cache(
  (workspaceId: string): Promise<MyChannels> => api(MyChannels, '/me/channels', { workspaceId }),
);

/** Which channels this server offers; the owner also sees the settings each still needs. */
export const getChannelSetup = (workspaceId: string): Promise<ChannelSetup> =>
  api(ChannelSetup, '/channels/setup', { workspaceId });

export const getChatConnections = cache(async (workspaceId: string) => {
  const [member, slack] = await Promise.all([
    getMyChannels(workspaceId),
    orNull(api(SlackStatus, '/slack', { workspaceId })),
  ]);
  return { member, slack, connections: chatConnections(member, slack) };
});

/** A new 15-minute link to the bot, or null when this server has no bot. */
export const newTelegramLink = (workspaceId: string): Promise<TelegramLink | null> =>
  orNull(api(TelegramLink, '/channels/telegram/link', { method: 'POST', workspaceId }));

/** A new 15-minute code for the Discord bot, and the link that adds it to a server. */
export const newDiscordLink = (workspaceId: string): Promise<DiscordLink | null> =>
  orNull(api(DiscordLink, '/channels/discord/link', { method: 'POST', workspaceId }));
