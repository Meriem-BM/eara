import type { AgentOrigin, AgentSurface, ConversationPlace } from '@eara/core';
import type { Company } from '../../datasets/company/company.ts';

/** Where a case is asked: a channel, the kind of place, and how the reply is shown there. */
export interface Place {
  id: PlaceId;
  origin: AgentOrigin;
  surface: AgentSurface;
  place: ConversationPlace;
  /** How the channel formats an answer, or null in the web app. */
  style: 'slack' | 'discord' | 'telegram' | 'email' | null;
}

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

/** Every place, named as the company names its chats. */
export function placesFor({
  name,
  channels,
}: Pick<Company, 'name' | 'channels'>): Record<PlaceId, Place> {
  const place = (
    id: PlaceId,
    where: ConversationPlace,
    style: Place['style'],
    surface: AgentSurface = 'chat',
  ): Place => ({ id, origin: ORIGINS[id], surface, place: where, style });

  return {
    'slack-dm': place('slack-dm', { kind: 'direct', name: null }, 'slack'),
    'slack-channel': place('slack-channel', { kind: 'group', name: channels.slack }, 'slack'),
    telegram: place('telegram', { kind: 'direct', name: null }, 'telegram'),
    discord: place('discord', { kind: 'group', name: channels.discord }, 'discord'),
    email: place('email', { kind: 'email', name }, 'email', 'email'),
    app: place('app', { kind: 'app', name: null }, null),
  };
}
