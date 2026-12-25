import { firstChannels } from '@web/common/utils/channels.ts';
import { getAssistant, getInterview, getMemoryCounts } from './assistant.ts';
import {
  getChannelSetup,
  getChatConnections,
  newDiscordLink,
  newTelegramLink,
} from './channels.ts';
import type { Membership } from './membership.ts';

/** Where this person can start talking to Eara, with what each place needs. */
export async function getFirstChannels({ workspaceId, role }: Membership) {
  const isOwner = role === 'owner';
  const [assistant, interview, setup, { member, slack }] = await Promise.all([
    getAssistant(workspaceId),
    getInterview(workspaceId),
    getChannelSetup(workspaceId),
    getChatConnections(workspaceId),
  ]);
  const offered = firstChannels(setup, { isOwner, slackAdded: slack?.teamId != null });
  // Only when they're needed: each link is a 15-minute code.
  const [telegramLink, discordLink, memory] = await Promise.all([
    offered.includes('telegram') && !member.telegram ? newTelegramLink(workspaceId) : null,
    offered.includes('discord') && !member.discord ? newDiscordLink(workspaceId) : null,
    getMemoryCounts(workspaceId, assistant.timezone),
  ]);
  return {
    workspaceId,
    assistant,
    isOwner,
    offered,
    /** Whether Eara can join meetings on this server. */
    meetings: setup.meetings.ready,
    member,
    slack,
    telegramUrl: telegramLink?.url ?? null,
    discordLink,
    firstQuestion: interview.firstQuestion,
    /** The interview is over, but nothing of it is in memory yet. */
    stillReading: interview.firstQuestion !== null && memory.current === 0,
  };
}

export type FirstChannels = Awaited<ReturnType<typeof getFirstChannels>>;
