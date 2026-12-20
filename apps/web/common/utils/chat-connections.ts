import type { MyChannels, SlackStatus } from '@eara/core';

/** Slack belongs to the company. The other links belong to the current member. */
export function chatConnections(member: MyChannels, slack: SlackStatus | null) {
  return [
    { id: 'slack', label: 'Slack', connected: slack?.teamName != null },
    { id: 'discord', label: 'Discord', connected: member.discord },
    { id: 'telegram', label: 'Telegram', connected: member.telegram },
  ] as const;
}

export type ChatConnections = ReturnType<typeof chatConnections>;
