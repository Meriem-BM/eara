import type { AgentOrigin } from '@eara/core';

export const PLACE_IDS = [
  'slack-dm',
  'slack-channel',
  'telegram',
  'discord',
  'email',
  'app',
] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

/** The channel each place is on: the same for every company. */
export const ORIGINS: Record<PlaceId, AgentOrigin> = {
  'slack-dm': 'slack',
  'slack-channel': 'slack',
  telegram: 'telegram',
  discord: 'discord',
  email: 'email',
  app: 'api',
};
