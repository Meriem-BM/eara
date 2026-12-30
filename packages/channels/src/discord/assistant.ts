import {
  type Answer,
  type ChatContext,
  type Connection,
  type DiscordMessageJob,
  isEaraError,
  type Scope,
} from '@eara/core';
import { COULD_NOT_ANSWER, formatAnswer } from '../common/format-answer.ts';
import { looksLikeLinkCode, verifyLinkCode } from '../common/link-code.ts';
import { SENT_PRIVATELY } from '../common/place-answer.ts';
import { replyRef } from '../common/reactions.ts';
import { RECENT, recentOrNone } from '../common/recent-messages.ts';
import { INTERVIEW } from '../onboarding/constants/questions.ts';
import { welcome } from '../onboarding/welcome.ts';
import type { DiscordAssistantDeps, DiscordOutcome } from './types/assistant.ts';

// Eara in Discord. A member links their direct messages, or a server channel, and what is said
// there is kept. A mention in a channel is answered privately, since everyone there would read it.

const REPLIES = {
  linkedChannel:
    "Linked this channel. I'll remember what's said here; mention me to ask, and I'll answer you in a direct message.",
  badCode: "That code has expired or isn't valid. Get a new one on Eara's Channels page.",
  takenAccount: "This code can't be used with this Discord account.",
  notLinked:
    "I don't know you yet. Get your code on Eara's Channels page, then send me: link <code>",
  channelNotLinked:
    "This channel isn't linked yet. Get a code on Eara's Channels page, then send it here: link <code>",
  askerNotLinked: 'Link your Discord account first: send me your code from Eara’s Channels page.',
} as const;

const LINK = /^!?link\s+(\S+)$/i;

export const createDiscordAssistant = (deps: DiscordAssistantDeps) => ({
  /** Links, or keeps the message and answers it when asked. `save` marks it kept. */
  handle: async (
    message: DiscordMessageJob,
    progress: { remembered: boolean },
    save: (progress: { remembered: boolean }, workspaceId: string) => Promise<void>,
  ): Promise<DiscordOutcome> => {
    const direct = message.guildId === null;
    const code = LINK.exec(message.text)?.[1];
    // In a server, "link please" is said to the others.
    if (code !== undefined && (direct || looksLikeLinkCode(code))) return link(deps, message, code);

    const connection = await deps.connections.findConnection('discord', message.channelId);
    if (connection === null) {
      const how = direct ? REPLIES.notLinked : REPLIES.channelNotLinked;
      if (direct || message.mentionsEara) await deps.discord.send(message.channelId, how);
      return direct ? 'not_linked' : 'ignored';
    }
    if (!progress.remembered) {
      await remember(deps, connection, message);
      await save({ remembered: true }, connection.workspaceId);
    }
    if (direct) return answerDirect(deps, connection, message);
    return message.mentionsEara ? answerMention(deps, connection, message) : 'remembered';
  },

  /** After the last try failed: tells whoever asked, where they did. */
  apologize: async ({ channelId, guildId, mentionsEara }: DiscordMessageJob): Promise<void> => {
    if (guildId !== null && !mentionsEara) return;
    const connection = await deps.connections.findConnection('discord', channelId);
    if (connection !== null) await deps.discord.send(channelId, COULD_NOT_ANSWER);
  },
});

/** A direct message is always answered, there. */
async function answerDirect(
  deps: DiscordAssistantDeps,
  connection: Connection,
  message: DiscordMessageJob,
): Promise<DiscordOutcome> {
  const scope = { workspaceId: connection.workspaceId, personId: connection.ownerId };
  const answer = await deps.answer(scope, message.text, await contextOf(deps, message));
  await sendAnswer(deps, scope, message.channelId, answer);
  return 'answered';
}

/** A mention in a server channel: answered by direct message, to a linked member only. */
async function answerMention(
  deps: DiscordAssistantDeps,
  connection: Connection,
  message: DiscordMessageJob,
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
  const context = await contextOf(deps, message);
  // No question back, since the answer would come there.
  const answer = await deps.answer(scope, message.text, { ...context, repliesElsewhere: true });
  await sendAnswer(deps, scope, await deps.discord.openDm(message.author.id), answer);
  await deps.discord.send(message.channelId, SENT_PRIVATELY);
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
      shared: guildId !== null,
      identity: { kind: 'discord', value: author.id },
    });
  } catch (error) {
    // Only the expected refusal gets an answer. Anything else is a real failure.
    if (!isEaraError(error) || error.code !== 'conflict') throw error;
    await deps.discord.send(channelId, REPLIES.takenAccount);
    return 'bad_code';
  }
  const hello =
    guildId === null
      ? welcome(await deps.interview.load(scope), INTERVIEW.onTheWeb)
      : REPLIES.linkedChannel;
  await deps.discord.send(channelId, hello);
  return 'linked';
}

/** A direct message is the member's alone, while a channel's audience grows with who writes. */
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
): Promise<ChatContext> {
  const recentMessages = await recentOrNone(
    deps.discord.history(message.channelId, { before: message.messageId, limit: RECENT }),
  );
  return {
    channelRef: `discord:${message.channelId}`,
    place: { kind: 'direct', name: null },
    recentMessages,
    message: { channel: 'discord', externalId: message.messageId },
  };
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
