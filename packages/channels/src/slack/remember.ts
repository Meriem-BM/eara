import type { ConversationParticipant, Scope, SlackMessageJob } from '@eara/core';
import type { SlackAssistantDeps, SlackUser } from '../common/types/slack.ts';

// What is kept of a Slack message, and whether it called on Eara.

const participant = (user: SlackUser): ConversationParticipant => ({
  name: user.name,
  handles: user.email === null ? [] : [{ kind: 'email', value: user.email }],
});

/** A channel is one thread, like a Telegram group: those who write in it can see it. */
export async function remember(
  deps: SlackAssistantDeps,
  owner: Scope,
  message: SlackMessageJob,
  sender: SlackUser,
  token: string,
): Promise<void> {
  const ref = `${message.teamId}:${message.channel}`;
  const { connectionId } =
    (await deps.connections.findConnection('slack', ref)) ??
    (await deps.link(owner, { channel: 'slack', externalRef: ref }));
  const direct = message.channelType === 'im';
  const name = direct ? null : await deps.slack.channelName(token, message.channel);
  const from = participant(sender);
  await deps.buffer(
    { connectionId, workspaceId: owner.workspaceId, ownerId: owner.personId },
    {
      channel: 'slack',
      threadExternalId: ref,
      title: direct ? 'Slack messages' : `Slack #${name ?? message.channel}`,
      audience: [from],
      ...(direct ? {} : { keepEarlierAudience: true }),
      message: {
        externalId: `${ref}:${message.ts}`,
        sender: from,
        at: new Date(Number(message.ts) * 1000).toISOString(),
        text: message.text,
      },
    },
  );
}

/** The question, when the message mentions Eara ('' for a mention alone); null when it doesn't. */
export function withoutMention(text: string, botUserId: string): string | null {
  const mention = `<@${botUserId}>`;
  if (!text.includes(mention)) return null;
  return text.replaceAll(mention, '').trim();
}
