import { type EnvSource, services } from '@eara/config';
import { CHANNEL_NAMES, type ChannelName, type ChannelSetup } from '@eara/core';

// What the API needs to offer each channel. The keys that send replies are the worker's
// alone, so they aren't looked for here. Only names: a value is never read.

const LINK = 'CHANNEL_LINK_SECRET';

const keys = (...schemas: Array<{ shape: object }>) => schemas.flatMap((s) => Object.keys(s.shape));

const NEEDS: Record<ChannelName, string[]> = {
  telegram: [...keys(services.TelegramWebhook), LINK],
  slack: keys(services.SlackApp),
  discord: [...keys(services.DiscordApp), LINK],
  email: [...keys(services.AssistantEmail, services.ResendWebhook), LINK],
  meetings: keys(services.Recall, services.RecallWebhook, services.VoicePage),
  calendar: keys(services.GoogleCalendar),
  github: keys(services.Github),
};

/** The channels whose settings are all there. */
export function offeredChannels(source: EnvSource): ChannelSetup {
  const isSet = (name: string) => (source[name] ?? '') !== '';
  return Object.fromEntries(
    CHANNEL_NAMES.map((channel) => [channel, NEEDS[channel].every(isSet)]),
  ) as ChannelSetup;
}
