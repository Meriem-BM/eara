import type { Scope } from '@eara/core';
import type { SlackAssistantDeps } from '../common/types/slack.ts';
import { memberOf } from './members.ts';

/** Past this many people, a channel answer goes to the asker alone. */
const MAX_ROOM = 25;

/** Everyone in the channel as members, the asker first; null when anyone there isn't one. */
export async function listenersOf(
  deps: SlackAssistantDeps,
  scope: Scope,
  token: string,
  channel: string,
  botUserId: string,
): Promise<string[] | null> {
  const userIds = await deps.slack.members(token, channel, MAX_ROOM);
  if (userIds === null) return null;
  const ids = new Set([scope.personId]);
  for (const userId of userIds.filter((id) => id !== botUserId)) {
    const user = await deps.slack.user(token, userId);
    if (user.bot) continue;
    const personId = await memberOf(deps, scope.workspaceId, user);
    if (personId === null) return null;
    ids.add(personId);
  }
  return [...ids].toSorted();
}
