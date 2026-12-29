import type { AgentSurface, ConversationPlace } from '@eara/core';
import type { Company } from '../../common/types/company.ts';
import { ORIGINS, type PlaceId } from '../constants/places.ts';
import type { Place } from '../types/place.ts';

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
