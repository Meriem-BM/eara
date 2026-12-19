import { type ChatContext, type ChatLine, isEaraError, type SlackMessageJob } from '@eara/core';
import type { SlackAssistantDeps } from '../common/types/slack.ts';

/** How many earlier messages in the chat the agent reads, to know what's going on. */
const RECENT = 12;

/**
 * Where it's asked, and the messages just before it there. Everyone the answer goes to
 * can already read those (the asker included, when it goes privately), so nothing widens.
 */
export async function contextOf(
  deps: SlackAssistantDeps,
  asked: { token: string; botUserId: string; message: SlackMessageJob; ref: string },
): Promise<ChatContext> {
  const { token, botUserId, message, ref } = asked;
  const direct = message.channelType === 'im';
  const name = direct ? null : await deps.slack.channelName(token, message.channel);
  return {
    channelRef: ref,
    place: direct
      ? { kind: 'direct', name: null }
      : { kind: 'group', name: `#${name ?? message.channel}` },
    recentMessages: await recentLines(deps, token, botUserId, message),
  };
}

async function recentLines(
  deps: SlackAssistantDeps,
  token: string,
  botUserId: string,
  message: SlackMessageJob,
): Promise<ChatLine[]> {
  const query = {
    before: message.ts,
    limit: RECENT,
    ...(message.threadTs === null ? {} : { threadTs: message.threadTs }),
  };
  // Context, not the question: a chat Slack won't list for the bot is answered without it.
  const lines = await deps.slack.history(token, message.channel, query).catch((error: unknown) => {
    if (isEaraError(error) && error.code === 'channel_unavailable') return [];
    throw error;
  });
  const names = new Map<string, string>([[botUserId, 'You (the assistant)']]);
  const nameOf = async (userId: string | null) => {
    if (userId === null) return 'An app';
    const known = names.get(userId);
    if (known !== undefined) return known;
    const { name } = await deps.slack.user(token, userId);
    names.set(userId, name);
    return name;
  };
  const read: ChatLine[] = [];
  for (const line of lines) {
    const text = line.text.replaceAll(`<@${botUserId}>`, '@you').trim();
    read.push({ speaker: await nameOf(line.user), text, at: new Date(Number(line.ts) * 1000) });
  }
  return read;
}
