import type { ChannelSetup, MyChannels, SlackStatus } from '@eara/core';

const CHATS = ['slack', 'telegram', 'discord', 'email'] as const;

export type FirstChannel = (typeof CHATS)[number];

export type ChatConnections = ReturnType<typeof chatConnections>;

/** Slack belongs to the company. The other links belong to the current member. */
export function chatConnections(member: MyChannels, slack: Pick<SlackStatus, 'teamName'> | null) {
  return [
    { id: 'slack', label: 'Slack', connected: slack?.teamName != null },
    { id: 'discord', label: 'Discord', connected: member.discord },
    { id: 'telegram', label: 'Telegram', connected: member.telegram },
  ] as const;
}

/** Where this person can start talking to Eara today: set up on this server, and open to them. */
export function firstChannels(
  setup: ChannelSetup,
  { isOwner, slackAdded }: { isOwner: boolean; slackAdded: boolean },
): FirstChannel[] {
  // Only the owner adds Slack. A teammate has nothing to do there before that.
  const open = (chat: FirstChannel) => chat !== 'slack' || isOwner || slackAdded;
  return CHATS.filter((chat) => setup[chat] && open(chat));
}

/** The company's Slack in the browser, where Eara is under Apps. */
export const slackUrl = (teamId: string): string => `https://app.slack.com/client/${teamId}`;

/** The chat a t.me link opens, in Telegram Web: t.me itself only offers the installed app. */
export function telegramWebUrl(link: string): string {
  const { pathname, searchParams } = new URL(link);
  const chat = new URLSearchParams({ domain: pathname.slice(1) });
  const code = searchParams.get('start');
  if (code !== null) chat.set('start', code);
  return `https://web.telegram.org/k/#?tgaddr=${encodeURIComponent(`tg://resolve?${chat}`)}`;
}
