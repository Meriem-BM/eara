import type {
  ChatContext,
  ChatLine,
  ConversationParticipant,
  MessageRef,
  Scope,
  SlackMessageJob,
} from '@eara/core';
import { RECENT, recentOrNone } from '../common/recent-messages.ts';
import { namesIn } from './people.ts';
import { readableText } from './text.ts';
import type { Asked, SlackAssistantDeps } from './types/assistant.ts';
import type { SlackUser } from './types/client.ts';

// A chat in Slack: how Eara names it, what is kept of it, and what was just said there.

/** The conversation, by team and channel, as every part of Eara names it. */
const conversationRef = ({ teamId, channel }: SlackMessageJob) => `${teamId}:${channel}`;

const messageRef = (message: SlackMessageJob): MessageRef => ({
  channel: 'slack',
  externalId: `${conversationRef(message)}:${message.ts}`,
});

/** A channel is one thread, like a Telegram group: those who write in it can see it. */
export async function remember(
  deps: SlackAssistantDeps,
  owner: Scope,
  message: SlackMessageJob,
  sender: SlackUser,
  token: string,
): Promise<void> {
  const ref = conversationRef(message);
  const direct = message.channelType === 'im';
  const linked = await deps.connections.findConnection('slack', ref);
  // The Slack may have belonged to another company before.
  const { connectionId } =
    linked?.workspaceId === owner.workspaceId
      ? linked
      : await deps.link(owner, { channel: 'slack', externalRef: ref, shared: !direct });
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
        externalId: messageRef(message).externalId,
        sender: from,
        at: timeOf(message.ts).toISOString(),
        text: message.text,
      },
    },
  );
}

/**
 * Where it's asked, and the messages just before it there. Everyone the answer goes to
 * can already read those (the asker included, when it goes privately), so nothing widens.
 */
export async function contextOf(deps: SlackAssistantDeps, asked: Asked): Promise<ChatContext> {
  const { token, message } = asked;
  const direct = message.channelType === 'im';
  const name = direct ? null : await deps.slack.channelName(token, message.channel);
  return {
    channelRef: conversationRef(message),
    place: direct
      ? { kind: 'direct', name: null }
      : { kind: 'group', name: `#${name ?? message.channel}` },
    recentMessages: await recentLines(deps, asked),
    message: messageRef(message),
  };
}

async function recentLines(
  deps: SlackAssistantDeps,
  { token, botUserId, message }: Asked,
): Promise<ChatLine[]> {
  const lines = await recentOrNone(
    deps.slack.history(token, message.channel, {
      before: message.ts,
      limit: RECENT,
      ...(message.threadTs === null ? {} : { threadTs: message.threadTs }),
    }),
  );

  const nameOf = namesIn(deps, { token, botUserId, botName: 'you' });
  const speakerOf = async (user: string | null) => {
    if (user === null) return 'An app';
    return user === botUserId ? 'You (the assistant)' : nameOf(user);
  };
  const read: ChatLine[] = [];
  for (const { user, text, ts } of lines) {
    read.push({
      speaker: await speakerOf(user),
      text: await readableText(text, nameOf),
      at: timeOf(ts),
      ...(user === null || user === botUserId ? { fromApp: true } : {}),
    });
  }
  return read;
}

const participant = (user: SlackUser): ConversationParticipant => ({
  name: user.name,
  handles: user.email === null ? [] : [{ kind: 'email', value: user.email }],
});

/** Slack writes a time as seconds since 1970, and uses it as the message's id. */
const timeOf = (ts: string) => new Date(Number(ts) * 1000);
