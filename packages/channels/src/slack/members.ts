import type { Scope } from '@eara/core';
import type { SlackAssistantDeps, SlackUser } from '../common/types/slack.ts';

// Who someone in a Slack is: the member who signs in with their Slack email, or nobody.

/** Who a Slack user is, as a member of the company with that Slack; null for anyone else. */
export async function reactorOf(
  deps: SlackAssistantDeps,
  teamId: string,
  user: string,
): Promise<Scope | null> {
  const install = await deps.installs.find(teamId);
  if (install === null) return null;
  const personId = await memberOf(
    deps,
    install.workspaceId,
    await deps.slack.user(install.botToken, user),
  );
  return personId === null ? null : { workspaceId: install.workspaceId, personId };
}

export async function memberOf(
  deps: SlackAssistantDeps,
  workspaceId: string,
  user: SlackUser,
): Promise<string | null> {
  if (user.email === null) return null;
  return deps.members.findMember(workspaceId, user.email);
}
