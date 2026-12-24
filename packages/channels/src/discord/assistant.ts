import {
  type Answer,
  type ChatContext,
  type Clock,
  type Connection,
  type ConnectionDirectory,
  type DiscordMessageJob,
  type InboundMessage,
  isEaraError,
  type Scope,
} from '@eara/core';
import { COULD_NOT_ANSWER, formatAnswer } from '../common/format-answer.ts';
import { verifyLinkCode } from '../common/link-code.ts';
import { SENT_PRIVATELY } from '../common/place-answer.ts';
import { replyRef } from '../common/reaction.ts';
import { RECENT, recentOrNone } from '../common/recent.ts';
import { INTERVIEW } from '../onboarding/questions.ts';
import type { InterviewStore } from '../onboarding/store.ts';
import { welcome } from '../onboarding/welcome.ts';
import type { DiscordClient } from './client.ts';

// Eara in Discord, as in Telegram: a member links their direct messages, or a server
// channel, with the code from Eara's Channels page. What is said there is kept. A
// direct message may be answered. In a channel, a mention is answered in a direct
// message, since everyone in the channel would read it.

const REPLIES = {
  linkedChannel:
    "Linked this channel. I'll remember what's said here; mention me to ask, and I'll answer you in a direct message.",
  badCode: "That code has expired or isn't valid. Get a new one on Eara's Channels page.",
  takenAccount: "This code can't be used with this Discord account.",
  notLinked:
    "I don't know you yet. Get your code on Eara's Channels page, then send me: link <code>",
  askerNotLinked: 'Link your Discord account first: send me your code from Eara’s Channels page.',
} as const;

const LINK = /^!?link\s+(\S+)$/i;

/** What the assistant needs in Discord, passed in so this package never depends on memory. */
export interface DiscordAssistantDeps {
  discord: DiscordClient;
  linkSecret: string;
  clock: Clock;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'discord';
      externalRef: string;
      shared: boolean;
      identity: { kind: 'discord'; value: string };
    },
  ): Promise<unknown>;
  /** Who the assistant is and what it knows so far, for its greeting. */
  interview: Pick<InterviewStore, 'load'>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Always answers (or says it doesn't know). */
  answer(scope: Scope, question: string, context: ChatContext): Promise<Answer>;
  /** The reply went out as `ref` (null when the channel didn't say): its run can learn it. */
  sent(scope: Scope, answer: Answer, ref: string | null): Promise<void>;
  /** A direct message: null when it was only a note. */
  reply(scope: Scope, message: string, context: ChatContext): Promise<Answer | null>;
}

export type DiscordOutcome =
  | 'linked'
  | 'bad_code'
  | 'not_linked'
  | 'ignored'
  | 'remembered'
  | 'answered';

export const createDiscordAssistant = (deps: DiscordAssistantDeps) => ({
  /** Links, or keeps the message and answers it when asked. `save` marks it kept. */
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

/** A direct message is answered there, unless it was only a note. */
async function answerDirect(
  deps: DiscordAssistantDeps,
  connection: Connection,
  message: DiscordMessageJob,
): Promise<DiscordOutcome> {
  const scope = { workspaceId: connection.workspaceId, personId: connection.ownerId };
  const answer = await deps.reply(scope, message.text, await contextOf(deps, message));
  if (answer === null) return 'remembered';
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
  await deps.discord.send(message.channelId, SENT_PRIVATELY);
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
