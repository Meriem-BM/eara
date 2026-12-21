import {
  type Answer,
  type ChatContext,
  type ChatLine,
  type Connection,
  type DiscordMessageJob,
  isEaraError,
  type Scope,
} from '@eara/core';
import type { DiscordAssistantDeps, DiscordOutcome } from '../common/types/discord.ts';
import { formatAnswer } from '../common/utils/format-answer.ts';
import { verifyLinkCode } from '../common/utils/link-code.ts';
import { replyRef } from '../common/utils/reaction.ts';

// Eara in Discord, as in Telegram: a member links their direct messages, or a server
// channel, with the code from Eara's Channels page. What is said there is kept. A
// direct message may be answered; in a channel, a mention is answered in a direct
// message, since everyone in the channel would read it.

const REPLIES = {
  linkedDm: 'Linked. What you send me here is remembered for you only. Ask me anything.',
  linkedChannel:
    "Linked this channel. I'll remember what's said here; mention me to ask, and I'll answer you in a direct message.",
  badCode: "That code has expired or isn't valid. Get a new one on Eara's Channels page.",
  takenAccount: "This code can't be used with this Discord account.",
  notLinked:
    "I don't know you yet. Get your code on Eara's Channels page, then send me: link <code>",
  sentPrivately: "I've sent you my answer in a direct message.",
  askerNotLinked: 'Link your Discord account first: send me your code from Eara’s Channels page.',
} as const;

const LINK = /^!?link\s+(\S+)$/i;

/** How many earlier messages in the chat the agent reads, to know what's going on. */
const RECENT = 12;

export const createDiscordAssistant = (deps: DiscordAssistantDeps) => ({
  /** Links, or keeps the message and answers it when asked; `save` marks it kept. */
  handle: async (
    message: DiscordMessageJob,
    progress: { remembered: boolean },
    save: (progress: { remembered: boolean }, workspaceId: string) => Promise<void>,
  ): Promise<DiscordOutcome> => {
    const code = LINK.exec(message.text)?.[1];
    if (code !== undefined) return link(deps, message, code);

    const direct = message.guildId === null;
    const connection = await deps.connections.findConnection('discord', message.channelId);
    if (connection === null) {
      if (direct) await deps.discord.send(message.channelId, REPLIES.notLinked);
      return direct ? 'not_linked' : 'ignored';
    }
    if (!progress.remembered) {
      await remember(deps, connection, message);
      await save({ remembered: true }, connection.workspaceId);
    }
    const ref = `discord:${message.channelId}`;
    if (direct) {
      const scope = { workspaceId: connection.workspaceId, personId: connection.ownerId };
      const answer = await deps.reply(scope, message.text, await contextOf(deps, message, ref));
      if (answer === null) return 'remembered';
      await sendAnswer(deps, scope, message.channelId, answer);
      return 'answered';
    }
    return message.mentionsEara ? answerMention(deps, connection, message, ref) : 'remembered';
  },
});

/** A mention in a server channel: answered by direct message, to a linked member only. */
async function answerMention(
  deps: DiscordAssistantDeps,
  connection: Connection,
  message: DiscordMessageJob,
  ref: string,
): Promise<DiscordOutcome> {
  const askerId = await deps.connections.findMemberByHandle(
    connection.workspaceId,
    'discord',
    message.author.id,
  );
  if (askerId === null) {
    await deps.discord.send(message.channelId, REPLIES.askerNotLinked);
    return 'remembered';
  }
  const scope = { workspaceId: connection.workspaceId, personId: askerId };
  const context = await contextOf(deps, message, ref);
  // No question back, since the answer would come there.
  const answer = await deps.answer(scope, message.text, { ...context, repliesElsewhere: true });
  await deps.discord.send(message.channelId, REPLIES.sentPrivately);
  await sendAnswer(deps, scope, await deps.discord.openDm(message.author.id), answer);
  return 'answered';
}

async function link(
  deps: DiscordAssistantDeps,
  { channelId, guildId, author }: DiscordMessageJob,
  code: string,
): Promise<DiscordOutcome> {
  const scope = verifyLinkCode(code, deps.linkSecret, deps.clock.now());
  if (scope === null) {
    await deps.discord.send(channelId, REPLIES.badCode);
    return 'bad_code';
  }
  try {
    await deps.link(scope, {
      channel: 'discord',
      externalRef: channelId,
      identity: { kind: 'discord', value: author.id },
    });
  } catch (error) {
    // Only the expected refusal gets an answer; anything else is a real failure.
    if (!isEaraError(error) || error.code !== 'conflict') throw error;
    await deps.discord.send(channelId, REPLIES.takenAccount);
    return 'bad_code';
  }
  await deps.discord.send(channelId, guildId === null ? REPLIES.linkedDm : REPLIES.linkedChannel);
  return 'linked';
}

/** A direct message is the member's alone; a channel's audience grows with who writes. */
async function remember(
  deps: DiscordAssistantDeps,
  connection: Connection,
  message: DiscordMessageJob,
): Promise<void> {
  const direct = message.guildId === null;
  const from = {
    name: message.author.name,
    handles: [{ kind: 'discord' as const, value: message.author.id }],
  };
  await deps.buffer(connection, {
    channel: 'discord',
    threadExternalId: message.channelId,
    title: direct ? 'Discord messages' : 'Discord channel',
    audience: [from],
    ...(direct ? {} : { keepEarlierAudience: true }),
    message: { externalId: message.messageId, sender: from, at: message.at, text: message.text },
  });
}

/**
 * The answer is read by the asker alone (a mention is answered in a direct message), and
 * they can already read the messages before it in the chat, so nothing widens.
 */
async function contextOf(
  deps: DiscordAssistantDeps,
  message: DiscordMessageJob,
  ref: string,
): Promise<ChatContext> {
  const query = { before: message.messageId, limit: RECENT };
  // Context, not the question: a chat Discord won't list for the bot is answered without it.
  const recentMessages: ChatLine[] = await deps.discord
    .history(message.channelId, query)
    .catch((error: unknown) => {
      if (isEaraError(error) && error.code === 'channel_unavailable') return [];
      throw error;
    });
  return { channelRef: ref, place: { kind: 'direct', name: null }, recentMessages };
}

async function sendAnswer(
  deps: DiscordAssistantDeps,
  scope: Scope,
  channelId: string,
  answer: Answer,
): Promise<void> {
  const messageId = await deps.discord.send(channelId, formatAnswer(answer, 'discord'));
  await deps.sent(
    scope,
    answer,
    messageId === null ? null : replyRef.discord(channelId, messageId),
  );
}
