import { isEaraError, type Scope } from '@eara/core';
import type { Asked, SlackAssistantDeps } from './types/assistant.ts';
import type { SlackUser } from './types/client.ts';

// Who someone in a Slack is: the member who signs in with their Slack email, or nobody.

/** Past this many people, a channel answer goes to the asker alone. */
const MAX_ROOM = 25;

/** Who a Slack user is, as a member of the company with that Slack, or null for anyone else. */
export async function reactorOf(
  deps: SlackAssistantDeps,
  teamId: string,
  user: string,
): Promise<Scope | null> {
  const install = await deps.installs.find(teamId);
  if (install === null) return null;
  const reactor = await deps.slack.user(install.botToken, user);
  const personId = await memberOf(deps, install.workspaceId, reactor);
  return personId === null ? null : { workspaceId: install.workspaceId, personId };
}

/** The member who signs in with this Slack user's email, or null. */
export async function memberOf(
  deps: SlackAssistantDeps,
  workspaceId: string,
  user: SlackUser,
): Promise<string | null> {
  if (user.email === null) return null;
  return deps.members.findMember(workspaceId, user.email);
}

/** Everyone in the channel, as members. Null when anyone there isn't one, or it's a crowd. */
export async function listenersOf(
  deps: SlackAssistantDeps,
  { message, scope, token, botUserId }: Asked,
): Promise<string[] | null> {
  const userIds = await deps.slack.members(token, message.channel, MAX_ROOM);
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

/** Names for the people a text mentions, each asked for once. `botName` is what Eara is called. */
export function namesIn(
  deps: Pick<SlackAssistantDeps, 'slack'>,
  { token, botUserId, botName }: { token: string; botUserId: string; botName: string },
): (userId: string) => Promise<string> {
  const names = new Map([[botUserId, botName]]);
  return async (userId) => {
    const known = names.get(userId);
    if (known !== undefined) return known;
    const name = await deps.slack.user(token, userId).then(
      (user) => user.name,
      (error: unknown) => {
        // Someone Slack won't describe (from another company) shouldn't lose the message.
        if (isEaraError(error) && error.code === 'channel_unavailable') return 'someone';
        throw error;
      },
    );
    names.set(userId, name);
    return name;
  };
}
