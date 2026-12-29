import type { AgentOrigin, AgentSurface, ConversationPlace } from '@eara/core';
import type { PlaceId } from '../constants/places.ts';

/** Where a case is asked: a channel, the kind of place, and how the reply is shown there. */
export interface Place {
  id: PlaceId;
  origin: AgentOrigin;
  surface: AgentSurface;
  place: ConversationPlace;
  /** How the channel formats an answer, or null in the web app. */
  style: 'slack' | 'discord' | 'telegram' | 'email' | null;
}
