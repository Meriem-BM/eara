import { cache } from 'react';
import { z } from 'zod';
import {
  CalendarStatus,
  ChannelSetup,
  DiscordLink,
  GithubStatus,
  MyChannels,
  SlackStatus,
  TelegramLink,
} from '@eara/core';
import { chatConnections } from '@web/common/utils/channels.ts';
import { api } from '@web/lib/api.ts';
import { orNull } from '@web/lib/errors.ts';

const SlackInstall = z.object({ url: z.url() });

export const getMyChannels = cache(
  (workspaceId: string): Promise<MyChannels> => api(MyChannels, '/me/channels', { workspaceId }),
);

/** Which channels this server offers. The owner also sees the settings each still needs. */
export const getChannelSetup = (workspaceId: string): Promise<ChannelSetup> =>
  api(ChannelSetup, '/channels/setup', { workspaceId });

export const getChatConnections = cache(async (workspaceId: string) => {
  const [member, slack] = await Promise.all([
    getMyChannels(workspaceId),
    orNull(api(SlackStatus, '/slack', { workspaceId })),
  ]);
  return { member, slack, connections: chatConnections(member, slack) };
});

/** Where the owner adds Eara to the company's Slack. */
export const newSlackInstall = (workspaceId: string): Promise<{ url: string }> =>
  api(SlackInstall, '/slack/start', { method: 'POST', workspaceId });

/** The member's own calendar. Null when this server has no Google set up. */
export const getCalendar = (workspaceId: string): Promise<CalendarStatus | null> =>
  orNull(api(CalendarStatus, '/calendar', { workspaceId }));

/** The member's own GitHub. Null when this server has no GitHub set up. */
export const getGithub = (workspaceId: string): Promise<GithubStatus | null> =>
  orNull(api(GithubStatus, '/github', { workspaceId }));

/** A new 15-minute link to the bot, or null when this server has no bot. */
export const newTelegramLink = (workspaceId: string): Promise<TelegramLink | null> =>
  orNull(api(TelegramLink, '/channels/telegram/link', { method: 'POST', workspaceId }));

/** A new 15-minute code for the Discord bot, and the link that adds it to a server. */
export const newDiscordLink = (workspaceId: string): Promise<DiscordLink | null> =>
  orNull(api(DiscordLink, '/channels/discord/link', { method: 'POST', workspaceId }));
