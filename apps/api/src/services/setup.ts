import { type EnvSource, services } from '@eara/config';
import { CHANNEL_NAMES, type ChannelName } from '@eara/core';

// What each channel needs, across the API and the worker (they read the same
// settings). Only names: a value is never read here.

const keys = (...schemas: Array<{ shape: object }>) => schemas.flatMap((s) => Object.keys(s.shape));
const LINK = 'CHANNEL_LINK_SECRET';

const NEEDS: Record<ChannelName, string[]> = {
  telegram: [...keys(services.TelegramWebhook, services.TelegramBot), LINK],
  slack: keys(services.SlackApp),
  discord: [...keys(services.DiscordApp, services.DiscordBot), LINK],
  email: [...keys(services.AssistantEmail, services.ResendWebhook, services.Resend), LINK],
  meetings: keys(services.Recall, services.RecallWebhook, services.VoicePage),
  calendar: keys(services.GoogleCalendar),
  github: keys(services.Github),
};

/** Per channel, the settings that are empty or missing. */
export function missingSettings(source: EnvSource): Record<ChannelName, string[]> {
  const set = (name: string) => (source[name] ?? '') !== '';
  return Object.fromEntries(
    CHANNEL_NAMES.map((channel) => [channel, NEEDS[channel].filter((name) => !set(name))]),
  ) as Record<ChannelName, string[]>;
}
