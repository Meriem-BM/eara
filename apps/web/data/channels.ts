import { CalendarStatus, MyChannels, TelegramLink } from '@eara/core';
import { api } from '@web/lib/api.ts';
import { orNull } from '@web/lib/errors.ts';

export const getMyChannels = (workspaceId: string): Promise<MyChannels> =>
  api(MyChannels, '/me/channels', { workspaceId });

/** Null when this server has no Google set up. */
export const getCalendar = (workspaceId: string): Promise<CalendarStatus | null> =>
  orNull(api(CalendarStatus, '/calendar', { workspaceId }));

/** A new 15-minute link to the bot, or null when this server has no bot. */
export const newTelegramLink = (workspaceId: string): Promise<TelegramLink | null> =>
  orNull(api(TelegramLink, '/channels/telegram/link', { method: 'POST', workspaceId }));
