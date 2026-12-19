import {
  type Answer,
  type ChatContext,
  type ChatLine,
  type ConversationParticipant,
  isEaraError,
  type Scope,
  type SlackMessageJob,
} from '@eara/core';
import type {
  SlackAssistantDeps,
  SlackOutcome,
  SlackProgress,
  SlackUser,
} from '../common/types/slack.ts';
import { formatAnswer } from '../common/utils/format-answer.ts';
import { replyRef } from '../common/utils/reaction.ts';

// Eara in a company's Slack. Everything people write where it is invited is kept;
// a direct message may be answered; in a channel, only a message that mentions it.
// A channel answer may use only what everyone in the channel may see: when someone
// there isn't a member, or that leaves nothing, the asker gets it privately.

/** Past this many people, a channel answer goes to the asker alone. */
const MAX_ROOM = 25;

const SENT_PRIVATELY = "I've sent you my answer in a direct message.";
const CANT_SHARE_HERE = "I can't share that here; I've sent you what I know.";
const MEMBERS_ONLY = 'I only work with the people of the company that added me to this Slack.';
const HELLO = 'Hi! What can I do for you?';

/** How many earlier messages in the chat the agent reads, to know what's going on. */
const RECENT = 12;

export const createSlackAssistant = (deps: SlackAssistantDeps) => ({
  /** Who reacted to a reply, as the member they are; null for anyone else. */
  reactor: (teamId: string, user: string) => reactorOf(deps, teamId, user),
  /**
   * Keeps the message, then answers it when asked. `save` records that it was kept,
   * so a retry after a failure only answers.
   */
  handle: async (
    message: SlackMessageJob,
    progress: SlackProgress,
    save: (progress: SlackProgress, workspaceId: string) => Promise<void>,
  ): Promise<SlackOutcome> => {
    const install = await deps.installs.find(message.teamId);
    if (install === null) return 'unknown_slack';
    const { workspaceId, botToken: token } = install;
    if (message.user === install.botUserId) return 'ignored';
    const sender = await deps.slack.user(token, message.user);
    if (sender.bot) return 'ignored';
    const personId = await memberOf(deps, workspaceId, sender);

    const direct = message.channelType === 'im';
    if (direct && personId === null) {
      await deps.slack.post(token, { channel: message.channel, text: MEMBERS_ONLY });
      return 'not_member';
    }
    const ref = `${message.teamId}:${message.channel}`;
    if (!progress.remembered) {
      const owner = direct && personId !== null ? personId : install.installerId;
      await remember(deps, { workspaceId, personId: owner }, message, sender, token);
      await save({ remembered: true }, workspaceId);
    }
    if (personId === null) return 'remembered';
    const scope = { workspaceId, personId };

    if (direct) {
      const text = message.text.replaceAll(`<@${install.botUserId}>`, '').trim();
      if (text === '') {
        await deps.slack.post(token, { channel: message.channel, text: HELLO });
        return 'answered';
      }
      const context = await contextOf(deps, { token, botUserId: install.botUserId, message, ref });
      const answer = await deps.reply(scope, text, context);
      if (answer === null) return 'remembered';
      await postAnswer(deps, { scope, token, teamId: message.teamId }, answer, {
        channel: message.channel,
      });
      return 'answered';
    }
    const question = withoutMention(message.text, install.botUserId);
    if (question === null) return 'remembered';
    const botUserId = install.botUserId;
    if (question === '') {
      const threadTs = message.threadTs ?? message.ts;
      await deps.slack.post(token, { channel: message.channel, text: HELLO, threadTs });
      return 'answered';
    }
    const context = await contextOf(deps, { token, botUserId, message, ref });
    await answerInChannel(deps, { scope, token, botUserId, message, question, context });
    return 'answered';
  },
});

/** Who a Slack user is, as a member of the company with that Slack; null for anyone else. */
async function reactorOf(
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

async function memberOf(
  deps: SlackAssistantDeps,
  workspaceId: string,
  user: SlackUser,
): Promise<string | null> {
  if (user.email === null) return null;
  return deps.members.findMember(workspaceId, user.email);
}

const participant = (user: SlackUser): ConversationParticipant => ({
  name: user.name,
  handles: user.email === null ? [] : [{ kind: 'email', value: user.email }],
});

/** A channel is one thread, like a Telegram group: those who write in it can see it. */
async function remember(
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
function withoutMention(text: string, botUserId: string): string | null {
  const mention = `<@${botUserId}>`;
  if (!text.includes(mention)) return null;
  return text.replaceAll(mention, '').trim();
}

/**
 * Where it's asked, and the messages just before it there. Everyone the answer goes to
 * can already read those (the asker included, when it goes privately), so nothing widens.
 */
async function contextOf(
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

async function answerInChannel(
  deps: SlackAssistantDeps,
  asked: {
    scope: Scope;
    token: string;
    botUserId: string;
    message: SlackMessageJob;
    question: string;
    context: ChatContext;
  },
): Promise<void> {
  const { scope, token, botUserId, message, question, context } = asked;
  const threadTs = message.threadTs ?? message.ts;
  const posting = { token, teamId: message.teamId };
  const toThread = (text: string) =>
    deps.slack.post(token, { channel: message.channel, text, threadTs });
  const answerInThread = (answer: Answer, answered: Scope) =>
    postAnswer(deps, { ...posting, scope: answered }, answer, {
      channel: message.channel,
      threadTs,
    });
  const answerAsker = async (answer: Answer) => {
    const channel = await deps.slack.openDm(token, message.user);
    await postAnswer(deps, { ...posting, scope }, answer, { channel });
  };

  const listenerIds = await listenersOf(deps, scope, token, message.channel, botUserId);
  if (listenerIds === null) {
    await toThread(SENT_PRIVATELY);
    await answerAsker(await deps.answer(scope, question, context));
    return;
  }
  if (listenerIds.length === 1) {
    await answerInThread(await deps.answer(scope, question, context), scope);
    return;
  }
  const sharedScope = { ...scope, listenerIds };
  const shared = await deps.answer(sharedScope, question, context);
  const own = shared.abstained ? await deps.answer(scope, question, context) : null;
  if (own === null || own.abstained) {
    await answerInThread(shared, sharedScope);
    return;
  }
  await toThread(CANT_SHARE_HERE);
  await answerAsker(own);
}

/** Posts an answer, then tells its run which message it went out as. */
async function postAnswer(
  deps: SlackAssistantDeps,
  posting: { scope: Scope; token: string; teamId: string },
  answer: Answer,
  where: { channel: string; threadTs?: string },
): Promise<void> {
  const ts = await deps.slack.post(posting.token, {
    ...where,
    text: formatAnswer(answer, 'slack'),
  });
  const ref = ts === null ? null : replyRef.slack(posting.teamId, where.channel, ts);
  await deps.sent(posting.scope, answer, ref);
}

/** Everyone in the channel as members, the asker first; null when anyone there isn't one. */
async function listenersOf(
  deps: SlackAssistantDeps,
  scope: Scope,
  token: string,
  channel: string,
  botUserId: string,
): Promise<string[] | null> {
  const userIds = await deps.slack.members(token, channel, MAX_ROOM);
  if (userIds === null) return null;
  const ids = new Set([scope.personId]);
  for (const userId of userIds.filter((id) => id !== botUserId)) {
    const user = await deps.slack.user(token, userId);
    if (user.bot) continue;
    const personId = await memberOf(deps, scope.workspaceId, user);
    if (personId === null) return null;
    ids.add(personId);
  }
  return [...ids].toSorted();
}
